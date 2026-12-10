"""Consultation du dernier releve et sauvegarde explicite depuis le frontend."""
from uuid import UUID

from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from common.constants import SENSOR_CATALOG
from devices.models import Device
from ..models import Reading
from ..services.live_store import get_latest_live_snapshot, get_measurement_command, persist_latest_live_snapshot
from ..services.presentation import serialize_live_snapshot


class LatestReadingsSnapshotView(APIView):
    """Priorite au live en memoire, puis repli sur la derniere valeur BDD de chaque capteur."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        """Retourne les dernieres lectures du device demande, ou selectionne un device disponible."""
        requested_device_id = request.query_params.get('device_id')
        if requested_device_id:
            try:
                requested_device_id = str(UUID(str(requested_device_id)))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
        live_snapshot = get_latest_live_snapshot(requested_device_id)
        if live_snapshot:
            return Response(serialize_live_snapshot(live_snapshot), status=status.HTTP_200_OK)

        # Le repli BDD n'est consulte que lorsqu'aucun snapshot live n'a ete trouve.
        readings_qs = Reading.objects.order_by('-measured_at', '-created_at')

        if requested_device_id:
            try:
                parsed_device_id = UUID(str(requested_device_id))
            except (TypeError, ValueError):
                return Response({'detail': 'Invalid device_id'}, status=status.HTTP_400_BAD_REQUEST)
            readings_qs = readings_qs.filter(device_id=parsed_device_id)

        latest_row = readings_qs.first()
        if not latest_row:
            # La commande doit rester visible avant la toute premiere mesure du device.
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

        # Les lignes sont triees : la premiere rencontree pour chaque type est sa derniere valeur connue.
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
    """Transforme le dernier releve live en mesures persistantes sur demande du navigateur."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        """Sauvegarde le dernier releve live, ou renvoie 404 si aucun releve n'est disponible."""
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
        # La reponse du clic confirme la persistance ; les prochaines lectures peuvent toujours provenir du cache live.
        body['source'] = 'database'
        return Response(body, status=status.HTTP_201_CREATED)
