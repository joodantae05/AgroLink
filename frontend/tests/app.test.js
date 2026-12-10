import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { readFile, readdir, access } from 'node:fs/promises';

// Seules les entrees/sorties du navigateur sont simulees ; les vrais modules ES sont importes.
const elements = new Map();
const storage = new Map();
const listeners = new Map();
const intervals = [];
globalThis.window = {
  location: { protocol: 'http:', hostname: 'localhost' },
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value)
  },
  setInterval: (callback) => intervals.push(callback)
};
globalThis.document = {
  getElementById: (id) => elements.get(id) || null,
  querySelectorAll: () => [],
  addEventListener: (name, callback) => listeners.set(name, callback)
};

const sensors = await import('../assets/js/domain/sensors.js');
const alerts = await import('../assets/js/domain/alerts.js');
const api = await import('../assets/js/api/client.js');
const controls = await import('../assets/js/ui/measurement-status.js');
const settings = await import('../assets/js/ui/settings.js');
const config = await import('../assets/js/config.js');
await import('../assets/js/main.js');

beforeEach(() => {
  elements.clear();
  storage.clear();
  intervals.length = 0;
  // Aucun test ne doit appeler le serveur Django ou un service externe par accident.
  globalThis.fetch = async () => { throw new Error('API non simulee'); };
});

function element(overrides = {}) {
  return { dataset: {}, classList: { remove() {}, add() {} }, ...overrides };
}

test('missing readings stay absent and do not raise threshold alerts', () => {
  assert.equal(sensors.getSensorState('temperature', null).label, 'Sans mesure');
  const snapshot = sensors.buildSnapshot(config.DEFAULT_SENSORS, new Map());
  assert.equal(sensors.hasUsableReadings(snapshot), false);
  assert.equal(alerts.buildAlerts(snapshot, null, 'latest').length, 0);
});

test('snapshot normalization skips empty values and keeps zero', () => {
  for (const value of [null, '', true, []]) {
    assert.equal(sensors.normalizeSnapshotReadings([{ type: 'temperature', value }]).size, 0);
  }
  assert.equal(sensors.normalizeSnapshotReadings([{ type: 'temperature', value: 0 }]).get('temperature'), 0);
});

test('a stopped measurement is not displayed as live', () => {
  const status = element();
  elements.set('live-status', status);
  controls.updateLiveStatus({ source: 'live', measurementStarted: false, receivedAt: new Date() }, [{ value: 20 }]);
  assert.equal(status.textContent, 'Mesure arretee');
});

test('measurement controls stay disabled while a command is pending', () => {
  const start = element({ dataset: { busy: '1' } });
  const stop = element({ dataset: { busy: '1' } });
  elements.set('start-measurements-button', start);
  elements.set('stop-measurements-button', stop);
  for (const measurementStarted of [false, true]) {
    controls.updateMeasurementControls({ measurementStarted }, []);
    assert.equal(start.disabled, true);
    assert.equal(stop.disabled, true);
  }
});

test('commands target the device whose snapshot is displayed', async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ device_id: 'displayed-device', readings: [] }) };
  };
  await api.loadLatestSnapshot();
  for (const command of [api.startMeasurements, api.stopMeasurements, api.saveLatestReadings]) {
    await command();
    assert.deepEqual(JSON.parse(requests.at(-1).options.body), { device_id: 'displayed-device' });
  }
});

test('threshold updates are shared by the rules and settings modules', () => {
  const previous = { ...sensors.sensorThresholds.temperature };
  elements.set('sensor', { value: 'temperature' });
  const min = {};
  const max = {};
  elements.set('min', min);
  elements.set('max', max);
  try {
    assert.equal(sensors.saveSensorThreshold('temperature', 10, 20), true);
    settings.updateThresholdForm(config.DEFAULT_SENSORS);
    assert.equal(min.value, 10);
    assert.equal(max.value, 20);
    assert.equal(sensors.getSensorState('temperature', 24).level, 'danger');
  } finally {
    sensors.saveSensorThreshold('temperature', previous.min, previous.max);
  }
});

test('alert history filters work without DOM dependencies and avoid duplicates', () => {
  const snapshot = sensors.buildSnapshot(config.DEFAULT_SENSORS, new Map([['temperature', 40]]));
  const now = new Date();
  alerts.recordAlertTransitions(snapshot, now);
  alerts.recordAlertTransitions(snapshot, now);
  assert.equal(alerts.loadAlertHistory().length, 1);
  assert.equal(alerts.buildAlerts([], now, 'history', { sensorType: 'temperature', period: '24h' }).length, 1);
  assert.equal(alerts.buildAlerts([], now, 'history', { sensorType: 'humidity_soil', period: '24h' }).length, 0);
});

test('entrypoint connects API, domain rules, rendering and measurement controls', async () => {
  for (const id of ['metrics-grid', 'readings-body', 'kpi-sensors', 'kpi-alerts', 'kpi-sync',
    'last-update', 'live-status', 'start-measurements-button', 'stop-measurements-button',
    'save-readings-button']) {
    elements.set(id, element({ addEventListener() {} }));
  }
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => url.endsWith('/sensors') ? { sensors: config.DEFAULT_SENSORS } : {
      device_id: 'greenhouse', source: 'live', measurement_started: true,
      received_at: new Date().toISOString(),
      readings: [{ type: 'temperature', value: 24, unit: 'c' }]
    }
  });
  await listeners.get('DOMContentLoaded')();
  assert.match(elements.get('metrics-grid').innerHTML, /Temperature/);
  assert.match(elements.get('readings-body').innerHTML, /24/);
  assert.equal(elements.get('kpi-sensors').textContent, '3');
  assert.equal(elements.get('live-status').textContent, 'Live actif');
  assert.equal(elements.get('start-measurements-button').disabled, true);
  assert.equal(elements.get('stop-measurements-button').disabled, false);
  assert.equal(elements.get('save-readings-button').disabled, false);
  assert.equal(intervals.length, 1);
});

test('every page references existing assets and loads the module entrypoint', async () => {
  const root = new URL('../', import.meta.url);
  const visitedStylesheets = new Set();
  // Suivre les imports CSS detecte aussi une feuille specialisee manquante apres un decoupage.
  async function checkStylesheet(url) {
    if (visitedStylesheets.has(url.href)) return;
    visitedStylesheets.add(url.href);
    const css = await readFile(url, 'utf8');
    for (const [, importedPath] of css.matchAll(/@import\s+url\(["']?([^"')]+)["']?\)\s*;/g)) {
      await checkStylesheet(new URL(importedPath, url));
    }
  }
  const pages = (await readdir(root)).filter((name) => name.endsWith('.html'));
  assert.equal(pages.length, 6);
  for (const page of pages) {
    const html = await readFile(new URL(page, root), 'utf8');
    assert.match(html, /<script type="module" src="assets\/js\/main\.js"><\/script>/);
    for (const [, asset] of html.matchAll(/(?:src|href)="(assets\/[^"?#]+)"/g)) {
      await access(new URL(asset, root));
      if (asset.endsWith('.css')) await checkStylesheet(new URL(asset, root));
    }
  }
});
