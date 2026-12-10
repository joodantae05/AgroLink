"""Snapshots et commandes volatils : ils sont perdus au redemarrage du processus Django."""

from copy import deepcopy
from threading import Lock

from django.db import transaction
from django.utils import timezone

from devices.models import Device
from ..models import Reading


_LOCK = Lock()
_SAVE_LOCK = Lock()
# Ces dictionnaires sont locaux a un processus. Plusieurs workers exigeraient un stockage partage.
_LIVE_SNAPSHOTS = {}
_MEASUREMENT_COMMANDS = {}


def _snapshot_sort_key(snapshot):
    """Classe d'abord par reception serveur pour selectionner le dernier envoi, meme avec une horloge IoT decalee."""
    return snapshot.get('received_at') or snapshot.get('measured_at') or timezone.now()


def put_live_snapshot(device, measured_at, rows, persisted=False):
    """Remplace le releve live du device ; persisted indique une ecriture BDD deja reussie."""
    readings = [
        {
            'type': row.sensor_type,
            'value': row.value,
            'unit': row.unit,
            'measured_at': row.measured_at,
        }
        for row in rows
    ]

    snapshot = {
        'device_id': str(device.id),
        'measured_at': measured_at,
        'received_at': timezone.now(),
        'readings': readings,
        'saved_at': timezone.now() if persisted else None,
        'saved_count': len(rows) if persisted else 0,
    }

    with _LOCK:
        _LIVE_SNAPSHOTS[str(device.id)] = snapshot

    return deepcopy(snapshot)


def get_latest_live_snapshot(device_id=None):
    """Renvoie une copie pour que le rendu JSON ne puisse pas modifier le cache partage."""
    with _LOCK:
        if device_id:
            snapshot = _LIVE_SNAPSHOTS.get(str(device_id))
            return deepcopy(snapshot) if snapshot else None

        if not _LIVE_SNAPSHOTS:
            return None

        snapshot = max(_LIVE_SNAPSHOTS.values(), key=_snapshot_sort_key)
        return deepcopy(snapshot)


def persist_latest_live_snapshot(device_id=None):
    """Renvoie (nombre insere, snapshot) ; un releve deja sauvegarde n'est jamais reinsere."""
    # Serialiser les sauvegardes evite les doublons lors de deux clics/requetes simultanes.
    with _SAVE_LOCK:
        return _persist_latest_live_snapshot(device_id)


def _persist_latest_live_snapshot(device_id):
    """Execute la sauvegarde sous le verrou appele par persist_latest_live_snapshot ; retourne (0, None) sans releve."""
    snapshot = get_latest_live_snapshot(device_id)
    if not snapshot:
        return 0, None
    if snapshot.get('saved_at'):
        return 0, snapshot

    with transaction.atomic():
        # Le verrou de ligne protege le device pendant l'insertion et la mise a jour de sa date de contact.
        device = Device.objects.select_for_update().filter(id=snapshot['device_id']).first()
        if not device:
            return 0, None

        rows = [
            Reading(
                device=device,
                sensor_type=item['type'],
                value=item['value'],
                unit=item['unit'],
                measured_at=item['measured_at'],
            )
            for item in snapshot['readings']
        ]

        if rows:
            # Inserer toutes les lectures du releve dans la meme transaction pour eviter une sauvegarde partielle.
            Reading.objects.bulk_create(rows)
            device.last_seen_at = timezone.now()
            device.save(update_fields=['last_seen_at'])

    saved_at = timezone.now()
    with _LOCK:
        current = _LIVE_SNAPSHOTS.get(snapshot['device_id'])
        # Une nouvelle mesure peut arriver pendant l'ecriture : ne pas la marquer comme sauvegardee.
        if current and current.get('received_at') == snapshot.get('received_at'):
            current['saved_at'] = saved_at
            current['saved_count'] = len(rows)

    snapshot['saved_at'] = saved_at
    snapshot['saved_count'] = len(rows)
    return len(rows), snapshot


def start_measurements(device):
    """Publie la commande que l'ESP8266 viendra lire lors de son prochain polling."""
    now = timezone.now()
    command = {
        'device_id': str(device.id),
        'started': True,
        'started_at': now,
        'stopped_at': None,
        'updated_at': now,
    }

    with _LOCK:
        _MEASUREMENT_COMMANDS[str(device.id)] = command

    return deepcopy(command)


def stop_measurements(device):
    """Publie l'arret en conservant la date du demarrage precedent, sans supprimer les mesures disponibles."""
    now = timezone.now()
    existing = get_measurement_command(device.id)
    command = {
        'device_id': str(device.id),
        'started': False,
        'started_at': existing.get('started_at'),
        'stopped_at': now,
        'updated_at': now,
    }

    with _LOCK:
        _MEASUREMENT_COMMANDS[str(device.id)] = command

    return deepcopy(command)


def get_measurement_command(device_id):
    """Un device sans commande connue reste arrete, notamment apres un redemarrage du backend."""
    with _LOCK:
        command = _MEASUREMENT_COMMANDS.get(str(device_id))
        if command:
            return deepcopy(command)

    return {
        'device_id': str(device_id),
        'started': False,
        'started_at': None,
        'stopped_at': None,
        'updated_at': None,
    }
