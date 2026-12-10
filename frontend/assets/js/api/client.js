// Echanges HTTP avec Django ; les vues ne connaissent ni les routes ni le format des requetes.

import { API_BASE, DEVICE_ID, DEFAULT_SENSORS } from '../config.js';
import { parseIsoDate } from '../core/format.js';
import { normalizeSensors, normalizeSnapshotReadings } from '../domain/sensors.js';

// Les actions ciblent le device affiche, meme si plusieurs cartes sont enregistrees.
let currentSnapshotDeviceId = DEVICE_ID;

/** Un catalogue local permet de rendre les pages meme lorsque l'API ne repond pas. */
export async function loadSensors() {
  try {
    const response = await fetch(`${API_BASE}/sensors`, {
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      throw new Error(`Unexpected status: ${response.status}`);
    }
    const body = await response.json();
    const sensors = normalizeSensors(body && body.sensors);
    if (sensors.length > 0) return sensors;
  } catch (_error) {
    // Une API indisponible ne doit pas empecher la construction des cartes du dashboard.
  }

  return DEFAULT_SENSORS;
}

/** Distingue les valeurs live, les valeurs sauvegardees et une API indisponible. */
export async function loadLatestSnapshot() {
  const params = new URLSearchParams();
  if (DEVICE_ID) params.set('device_id', DEVICE_ID);
  const query = params.toString();
  const url = `${API_BASE}/snapshot${query ? `?${query}` : ''}`;

  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`Unexpected status: ${response.status}`);
    }

    const body = await response.json();
    // Memoriser le device affiche pour que les prochains clics ciblent cette meme carte.
    currentSnapshotDeviceId = DEVICE_ID || (body && body.device_id ? String(body.device_id) : '');
    return {
      deviceId: body && body.device_id ? String(body.device_id) : '',
      measuredAt: parseIsoDate(body && body.measured_at),
      receivedAt: parseIsoDate(body && body.received_at),
      savedAt: parseIsoDate(body && body.saved_at),
      source: body && body.source ? String(body.source) : 'database',
      persisted: Boolean(body && body.persisted),
      measurementStarted: Boolean(body && body.measurement_started),
      valuesByType: normalizeSnapshotReadings(body && body.readings)
    };
  } catch (_error) {
    // Le rendu recoit un etat hors ligne explicite, sans transformer une absence en mesure nulle.
    return {
      deviceId: '',
      measuredAt: null,
      receivedAt: null,
      savedAt: null,
      source: 'offline',
      persisted: false,
      measurementStarted: false,
      valuesByType: new Map()
    };
  }
}

/**
 * Demande la sauvegarde du dernier releve live du device affiche.
 * La reponse contient saved : le nombre de mesures inserees, ou zero si le releve etait deja sauve.
 */
export async function saveLatestReadings() {
  const response = await fetch(`${API_BASE}/snapshot/save`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(currentSnapshotDeviceId ? { device_id: currentSnapshotDeviceId } : {})
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((body && body.detail) || `Unexpected status: ${response.status}`);
  }
  return body;
}

/** Publie une commande de demarrage ; l'ESP8266 l'appliquera lors de sa prochaine interrogation. */
export async function startMeasurements() {
  const response = await fetch(`${API_BASE}/measurement/start`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(currentSnapshotDeviceId ? { device_id: currentSnapshotDeviceId } : {})
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((body && body.detail) || `Unexpected status: ${response.status}`);
  }
  return body;
}

/** Publie la commande d'arret ; les dernieres valeurs restent consultables apres l'arret. */
export async function stopMeasurements() {
  const response = await fetch(`${API_BASE}/measurement/stop`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(currentSnapshotDeviceId ? { device_id: currentSnapshotDeviceId } : {})
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((body && body.detail) || `Unexpected status: ${response.status}`);
  }
  return body;
}
