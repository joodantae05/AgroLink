"""Reception et validation des mesures envoyees par le firmware."""
from math import isfinite

from django.db import transaction
from django.utils import timezone as dj_timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from common.constants import SENSOR_CATALOG, SENSOR_TYPES, SENSOR_UNITS
from devices.auth import DeviceAPIKeyAuthentication
from ..models import Reading
from ..permissions import IsDeviceAuthenticated
from ..serializers import TelemetryPayloadSerializer
from ..services.live_store import put_live_snapshot


class TelemetryIngestView(APIView):
    """Authentifie le device, filtre ses capteurs et alimente le live avec ou sans persistance."""
    authentication_classes = [DeviceAPIKeyAuthentication]
    permission_classes = [IsDeviceAuthenticated]

    def post(self, request, device_id):
        """Recoit l'enveloppe JSON du firmware et renvoie les compteurs live et BDD acceptes."""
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
        # Un capteur invalide n'empeche pas l'exploitation des autres valeurs du meme envoi.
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
            # Une unite fournie doit correspondre au catalogue ; une unite omise prend celle du catalogue.
            if unit and expected_unit and unit != expected_unit:
                continue

            try:
                numeric_value = float(value)
            except (TypeError, ValueError, OverflowError):
                continue
            if not isfinite(numeric_value):
                # NaN et infini ne sont pas des mesures exploitables et perturbent les reponses JSON.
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
            # Ne publier un snapshot marque persisted qu'apres la reussite de la transaction.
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
    """Fournit les types, libelles et unites pour construire les cartes et listes du frontend."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        """Expose le meme catalogue que celui utilise pour valider l'ingestion des capteurs."""
        return Response({'sensors': SENSOR_CATALOG}, status=status.HTTP_200_OK)
