const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

function loadApp() {
  const elements = new Map();
  const context = vm.createContext({
    window: {
      location: { protocol: 'http:', hostname: 'localhost' },
      localStorage: { getItem: () => null, setItem: () => {} }
    },
    document: {
      addEventListener() {},
      getElementById: (id) => elements.get(id) || null
    },
    URLSearchParams
  });
  vm.runInContext(fs.readFileSync(`${__dirname}/app.js`, 'utf8'), context);
  return { context, elements, run: (source) => vm.runInContext(source, context) };
}

test('missing readings stay absent and do not raise threshold alerts', () => {
  const app = loadApp();
  assert.equal(app.run("getSensorState('temperature', null).label"), 'Sans mesure');
  assert.equal(app.run('hasUsableReadings(buildSnapshot(DEFAULT_SENSORS, new Map()))'), false);
  assert.equal(app.run("buildAlerts(buildSnapshot(DEFAULT_SENSORS, new Map()), null, 'latest').length"), 0);
});

test('snapshot normalization skips empty values and keeps zero', () => {
  const app = loadApp();
  for (const value of ['null', "''", 'true', '[]']) {
    assert.equal(app.run(`normalizeSnapshotReadings([{type: 'temperature', value: ${value}}]).size`), 0);
  }
  assert.equal(app.run("normalizeSnapshotReadings([{type: 'temperature', value: 0}]).get('temperature')"), 0);
});

test('a stopped measurement is not displayed as live', () => {
  const app = loadApp();
  const status = { classList: { remove() {}, add() {} } };
  app.elements.set('live-status', status);
  app.run("updateLiveStatus({source: 'live', measurementStarted: false, receivedAt: new Date()}, [{value: 20}])");
  assert.equal(status.textContent, 'Mesure arretee');
});

test('measurement controls stay disabled while a command is pending', () => {
  const app = loadApp();
  const start = { dataset: { busy: '1' } };
  const stop = { dataset: { busy: '1' } };
  app.elements.set('start-measurements-button', start);
  app.elements.set('stop-measurements-button', stop);
  for (const started of [false, true]) {
    app.run(`updateMeasurementControls({measurementStarted: ${started}}, [])`);
    assert.equal(start.disabled, true);
    assert.equal(stop.disabled, true);
  }
});

test('commands target the device whose snapshot is displayed', async () => {
  const app = loadApp();
  const requests = [];
  app.context.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ device_id: 'displayed-device', readings: [] }) };
  };
  await app.run('loadLatestSnapshot()');
  for (const command of ['startMeasurements()', 'stopMeasurements()', 'saveLatestReadings()']) {
    await app.run(command);
    assert.deepEqual(JSON.parse(requests.at(-1).options.body), { device_id: 'displayed-device' });
  }
});
