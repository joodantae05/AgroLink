// Regles des capteurs et seuils ; ce module ne manipule pas le DOM.

import { DEFAULT_SENSOR_THRESHOLDS, IOT_SENSOR_TYPES, IOT_SENSOR_SET, SENSOR_LABELS_FR, THRESHOLDS_STORAGE_KEY } from '../config.js';
import { readStoredJson, writeStoredJson } from '../core/storage.js';
import { parseSensorValue } from '../core/format.js';

// Les seuils restent propres a ce navigateur. Les imports ES partagent cette valeur mise a jour.
export let sensorThresholds = loadSensorThresholds();

/** Repli sur les valeurs du montage si le stockage local est incomplet ou invalide. */
export function normalizeThreshold(sensorType, value) {
  const defaults = DEFAULT_SENSOR_THRESHOLDS[sensorType];
  if (!defaults || !value || typeof value !== 'object') return defaults;

  const min = Number(value.min);
  const max = Number(value.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return defaults;
  if (sensorType !== 'temperature' && (min < 0 || max > 100)) return defaults;

  return { min, max };
}

/** Reconstruit une plage valide pour chaque capteur a partir du stockage local et des valeurs par defaut. */
export function loadSensorThresholds() {
  const stored = readStoredJson(THRESHOLDS_STORAGE_KEY, {});
  return Object.fromEntries(
    IOT_SENSOR_TYPES.map((sensorType) => [
      sensorType,
      normalizeThreshold(sensorType, stored && stored[sensorType])
    ])
  );
}

/** Met a jour les seuils en memoire et retourne le resultat de leur enregistrement dans ce navigateur. */
export function saveSensorThreshold(sensorType, min, max) {
  const normalized = normalizeThreshold(sensorType, { min, max });
  if (
    !IOT_SENSOR_SET.has(sensorType) ||
    normalized.min !== Number(min) ||
    normalized.max !== Number(max)
  ) {
    return false;
  }

  sensorThresholds = {
    ...sensorThresholds,
    [sensorType]: normalized
  };
  return writeStoredJson(THRESHOLDS_STORAGE_KEY, sensorThresholds);
}

/**
 * Filtre le catalogue recu pour conserver les capteurs du montage, sans doublons.
 * L'ordre de IOT_SENSOR_TYPES stabilise l'ordre des cartes, independamment de la reponse API.
 */
export function normalizeSensors(rawSensors) {
  if (!Array.isArray(rawSensors)) return [];
  const byType = new Map();

  rawSensors.forEach((sensor) => {
      if (!sensor || typeof sensor !== 'object') return null;
      const type = typeof sensor.type === 'string' ? sensor.type.trim() : '';
      if (!type || !IOT_SENSOR_SET.has(type)) return null;
      if (byType.has(type)) return null;

      const labelRaw = typeof sensor.label === 'string' ? sensor.label.trim() : '';
      const unit = typeof sensor.unit === 'string' ? sensor.unit.trim().toLowerCase() : '';

      byType.set(type, {
        type,
        label: labelRaw || SENSOR_LABELS_FR[type] || type,
        unit
      });
      return null;
    });

  return IOT_SENSOR_TYPES.map((type) => byType.get(type)).filter(Boolean);
}

/** Retourne une Map type -> valeur, en ignorant les mesures inconnues, invalides ou dupliquees. */
export function normalizeSnapshotReadings(rawReadings) {
  if (!Array.isArray(rawReadings)) return new Map();

  const byType = new Map();
  rawReadings.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const type = typeof item.type === 'string' ? item.type.trim() : '';
    if (!type || !IOT_SENSOR_SET.has(type) || byType.has(type)) return;

    const numericValue = parseSensorValue(item.value);
    if (numericValue === null) return;
    byType.set(type, numericValue);
  });

  return byType;
}

/** Le niveau critique depend de l'ecart relatif a la borne depassee, pas de la valeur seule. */
export function getSensorState(sensorType, value) {
  const numericValue = parseSensorValue(value);
  if (numericValue === null) return { level: 'ok', label: 'Sans mesure' };

  const limits = sensorThresholds[sensorType];
  if (!limits) return { level: 'ok', label: 'Stable' };

  if (numericValue < limits.min || numericValue > limits.max) {
    const reference = numericValue < limits.min ? limits.min : limits.max;
    // Un depassement d'au moins 20 % de la borne franchie passe du niveau d'alerte au niveau critique.
    const distanceRatio = Math.abs(numericValue - reference) / Math.max(Math.abs(reference), 1);
    if (distanceRatio >= 0.2) return { level: 'danger', label: 'Critique' };
    return { level: 'warn', label: 'Hors plage' };
  }

  return { level: 'ok', label: 'Stable' };
}

/** Produit le texte de la plage cible affiche sous une mesure, avec l'unite du capteur. */
export function getTargetText(sensorType, unit) {
  const limits = sensorThresholds[sensorType];
  if (!limits) return 'Plage cible non definie';
  return `Cible ${limits.min}-${limits.max} ${unit}`;
}

/**
 * Assemble le catalogue et les valeurs API en objets { sensor, value, state } destines aux vues.
 * Un capteur sans lecture garde value=null pour etre affiche comme absent et non comme zero.
 */
export function buildSnapshot(sensors, valuesByType) {
  return sensors.map((sensor) => {
    const liveValue = valuesByType && valuesByType.has(sensor.type) ? valuesByType.get(sensor.type) : null;
    const value = Number.isFinite(liveValue) ? liveValue : null;
    return {
      sensor,
      value,
      state: getSensorState(sensor.type, value)
    };
  });
}

/** Indique si au moins une valeur peut etre affichee ou proposee a l'enregistrement. */
export function hasUsableReadings(snapshot) {
  return snapshot.some((item) => parseSensorValue(item.value) !== null);
}
