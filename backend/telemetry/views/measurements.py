"""Commandes partagees entre les boutons du navigateur et le bouton physique."""
from uuid import UUID

from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from devices.auth import DeviceAPIKeyAuthentication
from devices.models import Device
from ..permissions import IsDeviceAuthenticated
from ..services.live_store import get_measurement_command, start_measurements, stop_measurements
from ..services.presentation import serialize_measurement_command


class StartMeasurementsView(APIView):
    """Vue du frontend POC : choisit le device demande ou le dernier device actif, puis publie le demarrage."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        """Retourne la commande publiee ; l'arrivee des mesures depend ensuite du prochain polling de l'ESP."""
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
    """Publie un arret sans effacer les valeurs live ou les releves deja sauvegardes."""
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        """Utilise le meme choix de device que le demarrage pour modifier son etat souhaite."""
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
    """L'ESP lit la commande en GET et synchronise son bouton physique en POST."""
    authentication_classes = [DeviceAPIKeyAuthentication]
    permission_classes = [IsDeviceAuthenticated]

    def get_device(self, request, device_id):
        """Verifie que la cle API authentifie le meme device que l'identifiant present dans l'URL."""
        device = getattr(request, 'device', None)
        if not device or str(device.id) != str(device_id):
            return None
        return device

    def get(self, request, device_id):
        """Repond aux interrogations periodiques du firmware avec le dernier etat souhaite."""
        device = self.get_device(request, device_id)
        if not device:
            return Response({'detail': 'Device mismatch'}, status=status.HTTP_403_FORBIDDEN)

        command = get_measurement_command(device.id)
        return Response(serialize_measurement_command(command), status=status.HTTP_200_OK)

    def post(self, request, device_id):
        """Recoit un booleen started lorsque le bouton physique change l'etat local de la carte."""
        device = self.get_device(request, device_id)
        if not device:
            return Response({'detail': 'Device mismatch'}, status=status.HTTP_403_FORBIDDEN)

        started = request.data.get('started')
        if not isinstance(started, bool):
            return Response({'detail': 'started must be a boolean'}, status=status.HTTP_400_BAD_REQUEST)

        command = start_measurements(device) if started else stop_measurements(device)
        return Response(serialize_measurement_command(command), status=status.HTTP_200_OK)
