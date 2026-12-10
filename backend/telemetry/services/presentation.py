"""Conversion des objets internes en contrats JSON partages par les endpoints."""
from common.constants import SENSOR_CATALOG
from .live_store import get_measurement_command


def serialize_live_snapshot(snapshot):
    """Conserve un contrat JSON commun aux vues de lecture et de sauvegarde."""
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
        # La provenance live et la persistance sont independantes : un snapshot en memoire peut deja etre sauvegarde.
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
    """Convertit les dates Python en ISO-8601 tout en gardant null pour une transition encore absente."""
    return {
        'device_id': command['device_id'],
        'started': command['started'],
        'started_at': command['started_at'].isoformat() if command.get('started_at') else None,
        'stopped_at': command['stopped_at'].isoformat() if command.get('stopped_at') else None,
        'updated_at': command['updated_at'].isoformat() if command.get('updated_at') else None,
    }
