"""Permissions propres aux requetes signees par une cle de device."""
from rest_framework.permissions import BasePermission


class IsDeviceAuthenticated(BasePermission):
    """DeviceAPIKeyAuthentication doit avoir attache le device a la requete."""

    def has_permission(self, request, view):
        return hasattr(request, 'device')
