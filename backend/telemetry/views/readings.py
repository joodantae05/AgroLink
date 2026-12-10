"""Historique des mesures, limite aux devices appartenant a l'utilisateur connecte."""
from uuid import UUID
from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated
from ..models import Reading
from ..serializers import ReadingSerializer


class ReadingViewSet(viewsets.ReadOnlyModelViewSet):
    """Lecture de l'historique uniquement ; les ecritures passent par l'ingestion ou la sauvegarde live."""
    permission_classes = [IsAuthenticated]
    serializer_class = ReadingSerializer

    def get_queryset(self):
        """Limite les lectures au proprietaire connecte avant d'appliquer le filtre optionnel de device."""
        qs = Reading.objects.filter(device__owner=self.request.user).order_by('-measured_at')
        device_id = self.request.query_params.get('device_id')
        if device_id:
            try:
                UUID(str(device_id))
            except (TypeError, ValueError):
                # Un filtre invalide produit une liste vide, sans ouvrir l'acces aux autres devices.
                return qs.none()
            qs = qs.filter(device_id=device_id)
        return qs
