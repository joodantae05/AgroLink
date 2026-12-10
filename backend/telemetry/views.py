from math import isfinite
from uuid import UUID

from django.db import transaction
from django.utils import timezone as dj_timezone
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.constants import SENSOR_CATALOG, SENSOR_TYPES, SENSOR_UNITS
from devices.auth import DeviceAPIKeyAuthentication
from devices.models import Device
from .live_store import (
    get_latest_live_snapshot,
    get_measurement_command,
    persist_latest_live_snapshot,
    put_live_snapshot,
    start_measurements,
    stop_measurements,
)
from .models import Reading
from .serializers import ReadingSerializer, TelemetryPayloadSerializer


def serialize_live_snapshot(snapshot):
    measured_at = snapshot.get('measured_at')
    received_at = snapshot.get('received_at')
    saved_at = snapshot.get('saved_at')
    command = get_measurement_command(snapshot.get('device_id'))
    readings = []

    for item in snapshot.get('readings', []):
        item_measured_at = item.get('measured_at') or measured_at
        sensor_meta = next((sensor for sensor in SENSOR_CATALOG if sensor['type'] == item['type']), None)
        readings.append(
            {
                'type': item['type'],
                'label': sensor_meta['label'] if sensor_meta else item['type'],
                'unit': item['unit'],
                'value': item['value'],
                'measured_at': item_measured_at.isoformat() if item_measured_at else None,
            }
        )

    return {
        'device_id': snapshot.get('device_id'),
        'measured_at': measured_at.isoformat() if measured_at else None,
        'received_at': received_at.isoformat() if received_at else None,
        'saved_at': saved_at.isoformat() if saved_at else None,
        'source': 'live',
        'persisted': bool(saved_at),
        'measurement_started': command['started'],
        'readings': readings,
    }


def serialize_measurement_command(command):
    return {
        'device_id': command['device_id'],
        'started': command['started'],
        'started_at': command['started_at'].isoformat() if command.get('started_at') else None,
        'stopped_at': command['stopped_at'].isoformat() if command.get('stopped_at') else None,
        'updated_at': command['updated_at'].isoformat() if command.get('updated_at') else None,
    }


class IsDeviceAuthenticated:
    def has_permission(self, request, view):
        return hasattr(request, 'device')


class TelemetryIngestView(APIView):
    authentication_classes = [DeviceAPIKeyAuthentication]
    permission_classes = [IsDeviceAuthenticated]

    def post(self, request, device_id):
        device = getattr(request, 'device', None)
        if not device or str(device.id) != str(device_id):
            return Response({'detail': 'Device mismatch'}, status=status.HTTP_403_FORBIDDEN)

        serializer = TelemetryPayloadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data
        ts = payload.get('ts') or dj_timezone.now()
        readings = payload['readings']
        allowed_sensor_types = {sensor[0] for sensor in SENSOR_TYPES}

        rows = []
        for item in readings:
            sensor_type = item.get('type')
            value = item.get('value')
            raw_unit = item.get('unit', '')
            if not isinstance(sensor_type, str) or sensor_type not in allowed_sensor_types:
                continue
            if not isinstance(raw_unit, str) or isinstance(value, bool):
                continue
            unit = raw_unit.strip().lower()

            expected_unit = SENSOR_UNITS.get(sensor_type, '')
            if unit and expected_unit and unit != expected_unit:
                continue

            try:
                numeric_value = float(value)
            except (TypeError, ValueError, OverflowError):
                continue
            if not isfinite(numeric_value):
                continue

            rows.append(
                Reading(
                    device=device,
                    sensor_type=sensor_type,
                    value=numeric_value,
                    unit=expected_unit or unit,
                    measured_at=ts,
                )
            )

        persist = payload['persist']

        if rows:
            with transaction.atomic():
                if persist:
                    Reading.objects.bulk_create(rows)
                device.last_seen_at = dj_timezone.now()
                device.save(update_fields=['last_seen_at'])
            put_live_snapshot(device, ts, rows, persisted=persist)

        persisted_count = len(rows) if rows and persist else 0
        return Response(
            {
                'received': len(rows),
                'ingested': persisted_count,
                'live': len(rows),
                'persisted': persist,
            },
            status=status.HTTP_201_CREATED,
        )


class SensorCatalogView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'sensors': SENSOR_CATALOG}, status=status.HTTP_200_OK)


class LatestReadingsSnapshotView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        requested_device_id = request.query_params.get('device_id')
        if requested_device_id:
            try:
                requested_device_id = str(UUID(str(requested_device_id)))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
        live_snapshot = get_latest_live_snapshot(requested_device_id)
        if live_snapshot:
            return Response(serialize_live_snapshot(live_snapshot), status=status.HTTP_200_OK)

        readings_qs = Reading.objects.order_by('-measured_at', '-created_at')

        if requested_device_id:
            try:
                parsed_device_id = UUID(str(requested_device_id))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
            readings_qs = readings_qs.filter(device_id=parsed_device_id)

        latest_row = readings_qs.first()
        if not latest_row:
            device = (
                Device.objects.filter(id=parsed_device_id).first()
                if requested_device_id
                else Device.objects.filter(status='active').order_by('-created_at').first()
            )
            target_device_id = str(device.id) if device else requested_device_id
            return Response(
                {
                    'device_id': target_device_id,
                    'measured_at': None,
                    'received_at': None,
                    'source': 'database',
                    'persisted': True,
                    'measurement_started': get_measurement_command(target_device_id)['started'] if target_device_id else False,
                    'readings': [],
                },
                status=status.HTTP_200_OK,
            )

        target_device_id = str(latest_row.device_id)
        sensor_types = [sensor['type'] for sensor in SENSOR_CATALOG]

        rows = (
            Reading.objects.filter(device_id=target_device_id, sensor_type__in=sensor_types)
            .order_by('-measured_at', '-created_at')
        )

        latest_by_type = {}
        for row in rows:
            if row.sensor_type not in latest_by_type:
                latest_by_type[row.sensor_type] = row
            if len(latest_by_type) == len(sensor_types):
                break

        response_rows = []
        measured_at = None
        for sensor in SENSOR_CATALOG:
            sensor_type = sensor['type']
            row = latest_by_type.get(sensor_type)
            if not row:
                continue

            if measured_at is None or row.measured_at > measured_at:
                measured_at = row.measured_at

            response_rows.append(
                {
                    'type': sensor_type,
                    'label': sensor['label'],
                    'unit': sensor['unit'],
                    'value': row.value,
                    'measured_at': row.measured_at.isoformat(),
                }
            )

        return Response(
            {
                'device_id': target_device_id,
                'measured_at': measured_at.isoformat() if measured_at else None,
                'received_at': None,
                'source': 'database',
                'persisted': True,
                'measurement_started': get_measurement_command(target_device_id)['started'],
                'readings': response_rows,
            },
            status=status.HTTP_200_OK,
        )


class SaveLatestReadingsSnapshotView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        requested_device_id = request.data.get('device_id') or request.query_params.get('device_id')
        if requested_device_id:
            try:
                requested_device_id = UUID(str(requested_device_id))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
        saved_count, snapshot = persist_latest_live_snapshot(requested_device_id)
        if not snapshot:
            return Response({'detail': 'No live telemetry available'}, status=status.HTTP_404_NOT_FOUND)

        body = serialize_live_snapshot(snapshot)
        body['saved'] = saved_count
        body['persisted'] = True
        body['source'] = 'database'
        return Response(body, status=status.HTTP_201_CREATED)


class StartMeasurementsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        requested_device_id = request.data.get('device_id') or request.query_params.get('device_id')

        if requested_device_id:
            try:
                parsed_device_id = UUID(str(requested_device_id))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
            device = Device.objects.filter(id=parsed_device_id).first()
        else:
            device = Device.objects.filter(status='active').order_by('-created_at').first()

        if not device:
            return Response({'detail': 'No active device available'}, status=status.HTTP_404_NOT_FOUND)

        command = start_measurements(device)
        return Response(serialize_measurement_command(command), status=status.HTTP_200_OK)


class StopMeasurementsView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        requested_device_id = request.data.get('device_id') or request.query_params.get('device_id')

        if requested_device_id:
            try:
                parsed_device_id = UUID(str(requested_device_id))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
            device = Device.objects.filter(id=parsed_device_id).first()
        else:
            device = Device.objects.filter(status='active').order_by('-created_at').first()

        if not device:
            return Response({'detail': 'No active device available'}, status=status.HTTP_404_NOT_FOUND)

        command = stop_measurements(device)
        return Response(serialize_measurement_command(command), status=status.HTTP_200_OK)


class MeasurementCommandView(APIView):
    authentication_classes = [DeviceAPIKeyAuthentication]
    permission_classes = [IsDeviceAuthenticated]

    def get_device(self, request, device_id):
        device = getattr(request, 'device', None)
        if not device or str(device.id) != str(device_id):
            return None
        return device

    def get(self, request, device_id):
        device = self.get_device(request, device_id)
        if not device:
            return Response({'detail': 'Device mismatch'}, status=status.HTTP_403_FORBIDDEN)

        command = get_measurement_command(device.id)
        return Response(serialize_measurement_command(command), status=status.HTTP_200_OK)

    def post(self, request, device_id):
        device = self.get_device(request, device_id)
        if not device:
            return Response({'detail': 'Device mismatch'}, status=status.HTTP_403_FORBIDDEN)

        started = request.data.get('started')
        if not isinstance(started, bool):
            return Response({'detail': 'started must be a boolean'}, status=status.HTTP_400_BAD_REQUEST)

        command = start_measurements(device) if started else stop_measurements(device)
        return Response(serialize_measurement_command(command), status=status.HTTP_200_OK)


class ReadingViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = ReadingSerializer

    def get_queryset(self):
        qs = Reading.objects.filter(device__owner=self.request.user).order_by('-measured_at')
        device_id = self.request.query_params.get('device_id')
        if device_id:
            try:
                UUID(str(device_id))
            except (TypeError, ValueError):
                return qs.none()
            qs = qs.filter(device_id=device_id)
        return qs
