const DEFAULT_API_ORIGIN =
  window.location.protocol === 'http:' || window.location.protocol === 'https:'
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : 'http://localhost:8000';
const API_BASE = window.AGROLINK_API_BASE || `${DEFAULT_API_ORIGIN}/api/v1`;
const DEVICE_ID = window.AGROLINK_DEVICE_ID || '';
let currentSnapshotDeviceId = DEVICE_ID;
const LIVE_REFRESH_MS = 3000;
const THRESHOLDS_STORAGE_KEY = 'agrolink.sensor-thresholds.v1';
const ALERT_HISTORY_STORAGE_KEY = 'agrolink.alert-history.v1';
const ACTIVE_ALERTS_STORAGE_KEY = 'agrolink.active-alerts.v1';
const MAX_ALERT_HISTORY = 200;

const IOT_SENSOR_TYPES = ['temperature', 'humidity_air', 'humidity_soil'];
const IOT_SENSOR_SET = new Set(IOT_SENSOR_TYPES);

const SENSOR_LABELS_FR = {
  temperature: 'Temperature',
  humidity_air: 'Humidite air',
  humidity_soil: 'Humidite sol'
};

const SENSOR_HINTS = {
  temperature: 'Conserver une temperature de confort pour la plante.',
  humidity_air: 'Eviter les extremes pour limiter le stress de la plante.',
  humidity_soil: 'Maintenir une humidite du substrat reguliere.'
};

const DEFAULT_SENSOR_THRESHOLDS = {
  temperature: { min: 18, max: 30 },
  humidity_air: { min: 45, max: 80 },
  humidity_soil: { min: 35, max: 75 }
};

let sensorThresholds = loadSensorThresholds();

const DEFAULT_SENSORS = [
  { type: 'temperature', label: 'Temperature', unit: 'c' },
  { type: 'humidity_air', label: 'Humidite air', unit: '%' },
  { type: 'humidity_soil', label: 'Humidite sol', unit: '%' }
];

function readStoredJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (_error) {
    return fallback;
  }
}

function writeStoredJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_error) {
    return false;
  }
}

function normalizeThreshold(sensorType, value) {
  const defaults = DEFAULT_SENSOR_THRESHOLDS[sensorType];
  if (!defaults || !value || typeof value !== 'object') return defaults;

  const min = Number(value.min);
  const max = Number(value.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return defaults;
  if (sensorType !== 'temperature' && (min < 0 || max > 100)) return defaults;

  return { min, max };
}

function loadSensorThresholds() {
  const stored = readStoredJson(THRESHOLDS_STORAGE_KEY, {});
  return Object.fromEntries(
    IOT_SENSOR_TYPES.map((sensorType) => [
      sensorType,
      normalizeThreshold(sensorType, stored && stored[sensorType])
    ])
  );
}

function saveSensorThreshold(sensorType, min, max) {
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

function escapeHtml(value) {
  const input = value == null ? '' : String(value);
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeSensors(rawSensors) {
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

async function loadSensors() {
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
    // Silent fallback for static frontend mode.
  }

  return DEFAULT_SENSORS;
}

function parseIsoDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseSensorValue(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function normalizeSnapshotReadings(rawReadings) {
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

async function loadLatestSnapshot() {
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

function formatValue(value) {
  if (value === null || value === undefined || value === '') return '-';
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  const decimals = Number.isInteger(n) ? 0 : 1;
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatTimestamp(date) {
  if (!date) return '-';
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getStateBadgeClass(level) {
  if (level === 'danger') return 'danger';
  if (level === 'warn') return 'warn';
  return '';
}

function getSensorState(sensorType, value) {
  const numericValue = parseSensorValue(value);
  if (numericValue === null) return { level: 'ok', label: 'Sans mesure' };

  const limits = sensorThresholds[sensorType];
  if (!limits) return { level: 'ok', label: 'Stable' };

  if (numericValue < limits.min || numericValue > limits.max) {
    const reference = numericValue < limits.min ? limits.min : limits.max;
    const distanceRatio = Math.abs(numericValue - reference) / Math.max(Math.abs(reference), 1);
    if (distanceRatio >= 0.2) return { level: 'danger', label: 'Critique' };
    return { level: 'warn', label: 'Hors plage' };
  }

  return { level: 'ok', label: 'Stable' };
}

function getTargetText(sensorType, unit) {
  const limits = sensorThresholds[sensorType];
  if (!limits) return 'Plage cible non definie';
  return `Cible ${limits.min}-${limits.max} ${unit}`;
}

function buildSnapshot(sensors, valuesByType) {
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

function ensureMetricCards(sensors) {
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

function updateMetrics(snapshot, measuredAt) {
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

function populateReadings(snapshot, measuredAt) {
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

function populateSensorOptions(sensors) {
  const selectIds = ['sensor', 'alert-sensor'];

  selectIds.forEach((selectId) => {
    const select = document.getElementById(selectId);
    if (!select) return;

    const previousValue = select.value;
    const isAlertFilter = selectId === 'alert-sensor';

    const options = sensors.map(
      (sensor) =>
        `<option value="${escapeHtml(sensor.type)}">${escapeHtml(sensor.label)} (${escapeHtml(sensor.unit)})</option>`
    );

    if (isAlertFilter) {
      options.unshift('<option value="">Tous les capteurs</option>');
    }

    select.innerHTML = options.join('');

    if (previousValue && [...select.options].some((opt) => opt.value === previousValue)) {
      select.value = previousValue;
    }
  });
}

function getAlertDescriptor(item, measuredAt) {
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

function loadAlertHistory() {
  const history = readStoredJson(ALERT_HISTORY_STORAGE_KEY, []);
  return Array.isArray(history) ? history.filter((item) => item && item.sensorType && item.occurredAt) : [];
}

function recordAlertTransitions(snapshot, measuredAt) {
  const previousActive = readStoredJson(ACTIVE_ALERTS_STORAGE_KEY, {});
  const currentActive = {};
  const newEvents = [];

  snapshot.forEach((item) => {
    const alert = getAlertDescriptor(item, measuredAt);
    if (!alert) return;

    const fingerprint = `${alert.direction}:${alert.level}:${alert.boundary}`;
    currentActive[alert.sensorType] = fingerprint;
    if (!previousActive || previousActive[alert.sensorType] !== fingerprint) {
      newEvents.push(alert);
    }
  });

  writeStoredJson(ACTIVE_ALERTS_STORAGE_KEY, currentActive);
  if (newEvents.length === 0) return;

  const history = [...newEvents, ...loadAlertHistory()]
    .sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt))
    .slice(0, MAX_ALERT_HISTORY);
  writeStoredJson(ALERT_HISTORY_STORAGE_KEY, history);
}

function formatAlertForDisplay(alert) {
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

function getAlertPeriodStart(period) {
  const durations = {
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000
  };
  return new Date(Date.now() - (durations[period] || durations['24h']));
}

function buildAlerts(snapshot, measuredAt, mode) {
  if (mode !== 'history') {
    const priority = { danger: 2, warn: 1 };
    return snapshot
      .map((item) => getAlertDescriptor(item, measuredAt))
      .filter(Boolean)
      .sort((a, b) => priority[b.level] - priority[a.level])
      .slice(0, 3)
      .map(formatAlertForDisplay);
  }

  const sensorFilter = document.getElementById('alert-sensor');
  const periodFilter = document.getElementById('alert-period');
  const sensorType = sensorFilter ? sensorFilter.value : '';
  const periodStart = getAlertPeriodStart(periodFilter ? periodFilter.value : '24h');

  return loadAlertHistory()
    .filter((alert) => !sensorType || alert.sensorType === sensorType)
    .filter((alert) => {
      const occurredAt = parseIsoDate(alert.occurredAt);
      return occurredAt && occurredAt >= periodStart;
    })
    .slice(0, 50)
    .map(formatAlertForDisplay);
}

function populateAlerts(snapshot, measuredAt) {
  const list = document.getElementById('alert-list');
  if (!list) return 0;

  const mode = list.dataset.mode === 'history' ? 'history' : 'latest';
  const alerts = buildAlerts(snapshot, measuredAt, mode);

  if (alerts.length === 0) {
    const detail =
      mode === 'history'
        ? 'Aucun depassement enregistre pour les filtres selectionnes.'
        : 'Toutes les mesures sont dans les seuils configures.';
    list.innerHTML = `<div class="alert-item"><div><strong>Aucune alerte</strong><span>${escapeHtml(detail)}</span></div><span class="badge">OK</span></div>`;
    return 0;
  }

  list.innerHTML = alerts
    .map((alert) => {
      const badgeClass = getStateBadgeClass(alert.level);
      return `
        <div class="alert-item ${badgeClass}">
          <div>
            <strong>${escapeHtml(alert.title)}</strong>
            <span>${escapeHtml(alert.detail)}</span>
          </div>
          <span class="badge ${badgeClass}">${escapeHtml(alert.time)}</span>
        </div>
      `;
    })
    .join('');

  return alerts.length;
}

function populateKpis(snapshot, measuredAt, alertCount) {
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

function populateInsights(snapshot) {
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

function populateDeviceSensorState(snapshot) {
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

function hasUsableReadings(snapshot) {
  return snapshot.some((item) => parseSensorValue(item.value) !== null);
}

function setSaveStatus(message, level) {
  const statusEl = document.getElementById('save-status');
  if (!statusEl) return;

  statusEl.textContent = message || '';
  statusEl.classList.remove('is-warn', 'is-danger');
  if (level === 'warn') statusEl.classList.add('is-warn');
  if (level === 'danger') statusEl.classList.add('is-danger');
}

function setStartStatus(message, level) {
  const statusEl = document.getElementById('start-status');
  if (!statusEl) return;

  statusEl.textContent = message || '';
  statusEl.classList.remove('is-warn', 'is-danger');
  if (level === 'warn') statusEl.classList.add('is-warn');
  if (level === 'danger') statusEl.classList.add('is-danger');
}

function updateLiveStatus(liveSnapshot, snapshot) {
  const liveStatus = document.getElementById('live-status');
  const referenceDate = liveSnapshot.receivedAt || liveSnapshot.measuredAt;
  const ageSeconds = referenceDate ? (Date.now() - referenceDate.getTime()) / 1000 : null;
  const hasValues = hasUsableReadings(snapshot);

  let label = 'En attente';
  let level = 'warn';

  if (liveSnapshot.measurementStarted && liveSnapshot.source === 'live' && hasValues && ageSeconds !== null && ageSeconds <= 12) {
    label = 'Live actif';
    level = 'ok';
  } else if (liveSnapshot.measurementStarted) {
    label = 'Demarrage';
    level = 'warn';
  } else if (liveSnapshot.source === 'live' && hasValues) {
    label = 'Mesure arretee';
    level = 'warn';
  } else if (liveSnapshot.source === 'database' && hasValues) {
    label = 'Base';
    level = 'warn';
  } else if (liveSnapshot.source === 'offline') {
    label = 'API indisponible';
    level = 'danger';
  }

  if (liveStatus) {
    liveStatus.textContent = label;
    liveStatus.classList.remove('is-warn', 'is-danger');
    if (level === 'warn') liveStatus.classList.add('is-warn');
    if (level === 'danger') liveStatus.classList.add('is-danger');
  }
}

function updateMeasurementControls(liveSnapshot, snapshot) {
  const startButton = document.getElementById('start-measurements-button');
  const stopButton = document.getElementById('stop-measurements-button');
  const referenceDate = liveSnapshot.receivedAt || liveSnapshot.measuredAt;
  const ageSeconds = referenceDate ? Math.max(0, Math.round((Date.now() - referenceDate.getTime()) / 1000)) : null;
  const hasValues = hasUsableReadings(snapshot);

  const isBusy = (startButton && startButton.dataset.busy === '1') || (stopButton && stopButton.dataset.busy === '1');
  if (startButton) startButton.disabled = Boolean(isBusy || liveSnapshot.measurementStarted);
  if (stopButton) stopButton.disabled = Boolean(isBusy || !liveSnapshot.measurementStarted);

  if (liveSnapshot.measurementStarted && liveSnapshot.source === 'live' && ageSeconds !== null && ageSeconds <= 12) {
    setStartStatus(`Live recu il y a ${ageSeconds} s.`, 'ok');
  } else if (liveSnapshot.measurementStarted) {
    setStartStatus('Commande active, attente telemetrie.', 'warn');
  } else if (liveSnapshot.source === 'live' && hasValues) {
    setStartStatus('Mesures arretees. Dernier live conserve.', 'warn');
  } else {
    setStartStatus('Mesures non demarrees.', 'warn');
  }
}

function updateSaveButton(liveSnapshot, snapshot) {
  const saveButton = document.getElementById('save-readings-button');
  if (!saveButton) return;

  const isBusy = saveButton.dataset.busy === '1';
  const canSave = liveSnapshot.source === 'live' && !liveSnapshot.savedAt && hasUsableReadings(snapshot);
  saveButton.disabled = isBusy || !canSave;
}

async function saveLatestReadings() {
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

async function startMeasurements() {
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

async function stopMeasurements() {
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

async function refreshTelemetryView(sensors) {
  const liveSnapshot = await loadLatestSnapshot();
  const measuredAt = liveSnapshot.measuredAt || liveSnapshot.receivedAt || null;
  const snapshot = buildSnapshot(sensors, liveSnapshot.valuesByType);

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

function bindSaveButton(sensors) {
  const saveButton = document.getElementById('save-readings-button');
  if (!saveButton) return;

  saveButton.addEventListener('click', async () => {
    saveButton.dataset.busy = '1';
    saveButton.disabled = true;
    setSaveStatus('Enregistrement...', 'warn');

    try {
      const body = await saveLatestReadings();
      const saved = body.saved || 0;
      setSaveStatus(saved > 0 ? `${saved} mesure(s) enregistree(s).` : 'Mesure deja enregistree.', 'ok');
    } catch (_error) {
      setSaveStatus('Aucune mesure live a enregistrer.', 'danger');
    } finally {
      saveButton.dataset.busy = '0';
      await refreshTelemetryView(sensors);
    }
  });
}

function bindStartButton(sensors) {
  const startButton = document.getElementById('start-measurements-button');
  if (!startButton) return;

  startButton.addEventListener('click', async () => {
    startButton.dataset.busy = '1';
    startButton.disabled = true;
    setStartStatus('Commande envoyee...', 'warn');

    try {
      await startMeasurements();
      setStartStatus('Demarrage demande. En attente du live.', 'warn');
    } catch (_error) {
      setStartStatus('Impossible de demarrer les mesures.', 'danger');
    } finally {
      startButton.dataset.busy = '0';
      await refreshTelemetryView(sensors);
    }
  });
}

function bindStopButton(sensors) {
  const stopButton = document.getElementById('stop-measurements-button');
  if (!stopButton) return;

  stopButton.addEventListener('click', async () => {
    stopButton.dataset.busy = '1';
    stopButton.disabled = true;
    setStartStatus('Arret demande...', 'warn');

    try {
      await stopMeasurements();
      setStartStatus('Arret envoye. Le live va se figer.', 'ok');
    } catch (_error) {
      setStartStatus('Impossible d arreter les mesures.', 'danger');
    } finally {
      stopButton.dataset.busy = '0';
      await refreshTelemetryView(sensors);
    }
  });
}

function setThresholdStatus(message, level) {
  const status = document.getElementById('threshold-status');
  if (!status) return;

  status.textContent = message || '';
  status.classList.remove('is-warn', 'is-danger');
  if (level === 'warn') status.classList.add('is-warn');
  if (level === 'danger') status.classList.add('is-danger');
}

function updateThresholdForm(sensors) {
  const sensorSelect = document.getElementById('sensor');
  const minInput = document.getElementById('min');
  const maxInput = document.getElementById('max');
  const summary = document.getElementById('threshold-summary');
  if (!sensorSelect || !minInput || !maxInput) return;

  const sensorType = sensorSelect.value;
  const limits = sensorThresholds[sensorType];
  const sensor = sensors.find((item) => item.type === sensorType);
  if (!limits || !sensor) return;

  minInput.value = limits.min;
  maxInput.value = limits.max;
  minInput.min = sensorType === 'temperature' ? '' : '0';
  maxInput.max = sensorType === 'temperature' ? '' : '100';
  if (summary) {
    summary.textContent = `Plage active: ${formatValue(limits.min)} a ${formatValue(limits.max)} ${sensor.unit}.`;
  }
  setThresholdStatus('', 'ok');
}

function bindThresholdSettings(sensors) {
  const form = document.getElementById('threshold-form');
  const sensorSelect = document.getElementById('sensor');
  const minInput = document.getElementById('min');
  const maxInput = document.getElementById('max');
  if (!form || !sensorSelect || !minInput || !maxInput) return;

  sensorSelect.addEventListener('change', () => updateThresholdForm(sensors));
  updateThresholdForm(sensors);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const sensorType = sensorSelect.value;
    const min = Number(minInput.value);
    const max = Number(maxInput.value);

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      setThresholdStatus('Saisissez deux valeurs numeriques.', 'danger');
      return;
    }
    if (min >= max) {
      setThresholdStatus('La valeur minimale doit etre inferieure au maximum.', 'danger');
      return;
    }
    if (sensorType !== 'temperature' && (min < 0 || max > 100)) {
      setThresholdStatus('Les seuils d humidite doivent rester entre 0 et 100 %.', 'danger');
      return;
    }
    if (!saveSensorThreshold(sensorType, min, max)) {
      setThresholdStatus('Impossible de sauvegarder ces seuils.', 'danger');
      return;
    }

    updateThresholdForm(sensors);
    setThresholdStatus('Seuils sauvegardes et appliques aux alertes.', 'ok');
  });
}

function bindAlertFilters(sensors) {
  const applyButton = document.getElementById('apply-alert-filters');
  if (!applyButton) return;

  applyButton.addEventListener('click', () => {
    refreshTelemetryView(sensors);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const sensors = await loadSensors();
  ensureMetricCards(sensors);
  populateSensorOptions(sensors);
  bindSaveButton(sensors);
  bindStartButton(sensors);
  bindStopButton(sensors);
  bindThresholdSettings(sensors);
  bindAlertFilters(sensors);

  await refreshTelemetryView(sensors);
  window.setInterval(() => {
    refreshTelemetryView(sensors);
  }, LIVE_REFRESH_MS);
});
