// Rendu des cartes, tableaux et indicateurs du dashboard et de la page device.

import { SENSOR_HINTS } from '../config.js';
import { escapeHtml, formatValue, formatTimestamp, getStateBadgeClass } from '../core/format.js';
import { getTargetText } from '../domain/sensors.js';

/** Cree une seule fois les cartes du catalogue ; les rafraichissements suivants actualisent leur contenu. */
export function ensureMetricCards(sensors) {
  const grid = document.getElementById('metrics-grid');
  if (!grid) return;

  grid.innerHTML = sensors
    .map(
      (sensor) => `
      <article class="metric-card" data-metric="${escapeHtml(sensor.type)}">
        <div class="metric-label">${escapeHtml(sensor.label)}</div>
        <div class="metric-value">-</div>
        <div class="metric-unit">${escapeHtml(sensor.unit)}</div>
        <div class="metric-note">${escapeHtml(SENSOR_HINTS[sensor.type] || '')}</div>
        <span class="badge">-</span>
      </article>
    `
    )
    .join('');
}

/** Met a jour valeur, unite, cible et badge des cartes existantes a partir de leur attribut data-metric. */
export function updateMetrics(snapshot, measuredAt) {
  const byType = new Map(snapshot.map((item) => [item.sensor.type, item]));

  document.querySelectorAll('[data-metric]').forEach((card) => {
    const metricType = card.dataset.metric;
    const item = byType.get(metricType);
    if (!item) return;

    const valueEl = card.querySelector('.metric-value');
    const unitEl = card.querySelector('.metric-unit');
    const noteEl = card.querySelector('.metric-note');
    const badgeEl = card.querySelector('.badge');

    if (valueEl) valueEl.textContent = formatValue(item.value);
    if (unitEl) unitEl.textContent = item.sensor.unit;
    if (noteEl) noteEl.textContent = getTargetText(item.sensor.type, item.sensor.unit);
    if (badgeEl) {
      badgeEl.textContent = item.state.label;
      badgeEl.classList.remove('warn', 'danger');
      const badgeClass = getStateBadgeClass(item.state.level);
      if (badgeClass) badgeEl.classList.add(badgeClass);
    }
  });

  const lastUpdate = document.getElementById('last-update');
  if (lastUpdate) lastUpdate.textContent = formatTimestamp(measuredAt);
}

/** Reconstruit les lignes du tableau des dernieres mesures en echappant les valeurs inserees dans le HTML. */
export function populateReadings(snapshot, measuredAt) {
  const table = document.getElementById('readings-body');
  if (!table) return;

  table.innerHTML = snapshot
    .map((item) => {
      const badgeClass = getStateBadgeClass(item.state.level);
      return `
        <tr>
          <td>${escapeHtml(item.sensor.label)}</td>
          <td>${escapeHtml(formatValue(item.value))}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(item.state.label)}</span></td>
          <td>${escapeHtml(item.sensor.unit)}</td>
          <td>${escapeHtml(formatTimestamp(measuredAt))}</td>
        </tr>
      `;
    })
    .join('');
}

/** Affiche le nombre de capteurs declares, le nombre d'alertes affichees et l'heure de synchronisation. */
export function populateKpis(snapshot, measuredAt, alertCount) {
  const sensorsEl = document.getElementById('kpi-sensors');
  const alertsEl = document.getElementById('kpi-alerts');
  const syncEl = document.getElementById('kpi-sync');

  if (sensorsEl) sensorsEl.textContent = `${snapshot.length}`;
  if (alertsEl) alertsEl.textContent = `${alertCount}`;
  if (syncEl) {
    syncEl.textContent = measuredAt
      ? measuredAt.toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit'
        })
      : '-';
  }
}

/** Resume les trois mesures et donne la priorite au premier capteur critique, puis a un capteur en alerte. */
export function populateInsights(snapshot) {
  const list = document.getElementById('insights-list');
  if (!list) return;

  const critical = snapshot.find((item) => item.state.level === 'danger');
  const caution = snapshot.find((item) => item.state.level === 'warn');
  const temperature = snapshot.find((item) => item.sensor.type === 'temperature');
  const humidityAir = snapshot.find((item) => item.sensor.type === 'humidity_air');
  const humiditySoil = snapshot.find((item) => item.sensor.type === 'humidity_soil');
  const lines = [
    temperature
      ? `Temperature: ${formatValue(temperature.value)} ${temperature.sensor.unit} (${temperature.state.label}).`
      : 'Temperature: information non disponible.',
    humidityAir
      ? `Humidite air: ${formatValue(humidityAir.value)} ${humidityAir.sensor.unit} (${humidityAir.state.label}).`
      : 'Humidite air: information non disponible.',
    humiditySoil
      ? `Humidite sol: ${formatValue(humiditySoil.value)} ${humiditySoil.sensor.unit} (${humiditySoil.state.label}).`
      : 'Humidite sol: information non disponible.',
    critical
      ? `Priorite: corriger ${critical.sensor.label} des que possible.`
      : caution
        ? `A surveiller: ${caution.sensor.label} proche de la limite.`
        : 'Aucune alerte capteur detectee.'
  ];

  list.innerHTML = lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
}

/** Construit les cartes detaillees de la page device avec les memes etats que le dashboard. */
export function populateDeviceSensorState(snapshot) {
  const grid = document.getElementById('device-sensors-grid');
  if (!grid) return;

  grid.innerHTML = snapshot
    .map((item) => {
      const badgeClass = getStateBadgeClass(item.state.level);
      const hint = SENSOR_HINTS[item.sensor.type] || '';
      return `
        <article class="metric-card">
          <div class="metric-label">${escapeHtml(item.sensor.label)}</div>
          <div class="metric-value">${escapeHtml(formatValue(item.value))}</div>
          <div class="metric-unit">${escapeHtml(item.sensor.unit)}</div>
          <span class="badge ${badgeClass}">${escapeHtml(item.state.label)}</span>
          <div class="metric-note">${escapeHtml(hint)}</div>
        </article>
      `;
    })
    .join('');
}
