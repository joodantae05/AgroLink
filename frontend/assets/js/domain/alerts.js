// Historique local des changements d'alerte, independant du rendu des pages.

import { ACTIVE_ALERTS_STORAGE_KEY, ALERT_HISTORY_STORAGE_KEY, MAX_ALERT_HISTORY } from '../config.js';
import { readStoredJson, writeStoredJson } from '../core/storage.js';
import { formatValue, parseIsoDate, parseSensorValue } from '../core/format.js';
import { sensorThresholds } from './sensors.js';

/** Cree une description d'alerte hors plage ; retourne null pour une mesure normale ou absente. */
export function getAlertDescriptor(item, measuredAt) {
  const limits = sensorThresholds[item.sensor.type];
  const value = parseSensorValue(item.value);
  if (!limits || value === null || item.state.level === 'ok') return null;

  const direction = value < limits.min ? 'low' : 'high';
  const boundary = direction === 'low' ? limits.min : limits.max;
  return {
    id: `${item.sensor.type}-${Date.now()}`,
    sensorType: item.sensor.type,
    sensorLabel: item.sensor.label,
    unit: item.sensor.unit,
    value,
    level: item.state.level,
    direction,
    boundary,
    measuredAt: measuredAt ? measuredAt.toISOString() : null,
    occurredAt: new Date().toISOString()
  };
}

/** Relit les evenements locaux et retire les entrees incompletes avant leur affichage. */
export function loadAlertHistory() {
  const history = readStoredJson(ALERT_HISTORY_STORAGE_KEY, []);
  return Array.isArray(history) ? history.filter((item) => item && item.sensorType && item.occurredAt) : [];
}

/** Une alerte identique deja active ne cree pas une nouvelle entree toutes les trois secondes. */
export function recordAlertTransitions(snapshot, measuredAt) {
  const previousActive = readStoredJson(ACTIVE_ALERTS_STORAGE_KEY, {});
  const currentActive = {};
  const newEvents = [];

  snapshot.forEach((item) => {
    const alert = getAlertDescriptor(item, measuredAt);
    if (!alert) return;

    // Une nouvelle valeur ne suffit pas a creer un evenement : direction, niveau ou borne doivent changer.
    const fingerprint = `${alert.direction}:${alert.level}:${alert.boundary}`;
    currentActive[alert.sensorType] = fingerprint;
    if (!previousActive || previousActive[alert.sensorType] !== fingerprint) {
      newEvents.push(alert);
    }
  });

  writeStoredJson(ACTIVE_ALERTS_STORAGE_KEY, currentActive);
  if (newEvents.length === 0) return;

  // Garder les evenements les plus recents et borner la taille du stockage du navigateur.
  const history = [...newEvents, ...loadAlertHistory()]
    .sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt))
    .slice(0, MAX_ALERT_HISTORY);
  writeStoredJson(ALERT_HISTORY_STORAGE_KEY, history);
}

/** Prepare les libelles, la valeur et l'heure locale d'un evenement pour les gabarits HTML. */
export function formatAlertForDisplay(alert) {
  const occurredAt = parseIsoDate(alert.occurredAt) || new Date();
  const directionLabel = alert.direction === 'low' ? 'sous le minimum' : 'au-dessus du maximum';
  const thresholdLabel = alert.direction === 'low' ? 'Minimum' : 'Maximum';
  return {
    level: alert.level,
    title: `${alert.sensorLabel} - ${directionLabel}`,
    detail: `${formatValue(alert.value)} ${alert.unit} | ${thresholdLabel}: ${formatValue(alert.boundary)} ${alert.unit}`,
    time: occurredAt.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  };
}

/** Traduit le filtre 24h/7d/30d en date de debut ; un filtre inconnu utilise les dernieres 24 heures. */
export function getAlertPeriodStart(period) {
  const durations = {
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000
  };
  return new Date(Date.now() - (durations[period] || durations['24h']));
}

/**
 * Mode courant : jusqu'a trois alertes triees par gravite depuis les mesures affichees.
 * Mode historique : jusqu'a cinquante evenements locaux filtres par capteur et par periode.
 */
export function buildAlerts(snapshot, measuredAt, mode, { sensorType = '', period = '24h' } = {}) {
  if (mode !== 'history') {
    const priority = { danger: 2, warn: 1 };
    return snapshot
      .map((item) => getAlertDescriptor(item, measuredAt))
      .filter(Boolean)
      .sort((a, b) => priority[b.level] - priority[a.level])
      .slice(0, 3)
      .map(formatAlertForDisplay);
  }

  const periodStart = getAlertPeriodStart(period);

  return loadAlertHistory()
    .filter((alert) => !sensorType || alert.sensorType === sensorType)
    .filter((alert) => {
      const occurredAt = parseIsoDate(alert.occurredAt);
      return occurredAt && occurredAt >= periodStart;
    })
    .slice(0, 50)
    .map(formatAlertForDisplay);
}
