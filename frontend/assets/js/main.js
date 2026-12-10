// Point d'entree : assemble les modules et orchestre un cycle de mise a jour des pages.
import { LIVE_REFRESH_MS } from './config.js';
import { loadSensors, loadLatestSnapshot } from './api/client.js';
import { buildSnapshot } from './domain/sensors.js';
import { recordAlertTransitions } from './domain/alerts.js';
import { ensureMetricCards, updateMetrics, populateReadings, populateKpis, populateInsights, populateDeviceSensorState } from './ui/dashboard.js';
import { populateAlerts, bindAlertFilters } from './ui/alerts.js';
import { updateLiveStatus, updateMeasurementControls, updateSaveButton } from './ui/measurement-status.js';
import { bindSaveButton, bindStartButton, bindStopButton } from './ui/measurement-actions.js';
import { populateSensorOptions, bindThresholdSettings } from './ui/settings.js';

/**
 * Execute un cycle complet depuis un seul snapshot API pour garder toutes les zones de la page coherentes.
 * sensors est le catalogue charge au demarrage ; le resultat renvoie les donnees API et leur version metier.
 */
export async function refreshTelemetryView(sensors) {
  const liveSnapshot = await loadLatestSnapshot();
  const measuredAt = liveSnapshot.measuredAt || liveSnapshot.receivedAt || null;
  const snapshot = buildSnapshot(sensors, liveSnapshot.valuesByType);

  // Enregistrer les changements avant le rendu permet a la page historique d'afficher le nouvel evenement.
  recordAlertTransitions(snapshot, measuredAt);
  updateMetrics(snapshot, measuredAt);
  populateReadings(snapshot, measuredAt);
  const alertCount = populateAlerts(snapshot, measuredAt);
  populateKpis(snapshot, measuredAt, alertCount);
  populateInsights(snapshot);
  populateDeviceSensorState(snapshot);
  updateLiveStatus(liveSnapshot, snapshot);
  updateMeasurementControls(liveSnapshot, snapshot);
  updateSaveButton(liveSnapshot, snapshot);

  return { liveSnapshot, snapshot };
}

// Les memes modules servent les six pages : chaque fonction de vue ignore les elements absents de la page.
document.addEventListener('DOMContentLoaded', async () => {
  const sensors = await loadSensors();
  ensureMetricCards(sensors);
  populateSensorOptions(sensors);
  // Fournir ce rappel aux boutons evite que les modules UI importent le point d'entree et creent un cycle.
  const refresh = () => refreshTelemetryView(sensors);
  bindSaveButton(refresh);
  bindStartButton(refresh);
  bindStopButton(refresh);
  bindThresholdSettings(sensors);
  bindAlertFilters(refresh);

  await refreshTelemetryView(sensors);
  // Relire periodiquement l'API pour suivre le live et les actions du bouton physique de l'ESP8266.
  window.setInterval(() => {
    refreshTelemetryView(sensors);
  }, LIVE_REFRESH_MS);
});
