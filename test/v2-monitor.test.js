'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Telemetry } = require('../lib/transports/telemetry');
const { monitor, CONNECTIONS_FILE, previousSession } = require('../lib/transports/monitor');
const { target } = require('../engines/universal/lib/status');
const { STATUS_FILE } = require('../engines/shading/lib/status-store');

const now = 200000;
const light = { id: 'scene-light', name: 'Light', shellyDeviceId: 'shellypro-aabbccddeeff', host: '192.0.2.1' };
const blind = { area: 'shading', id: 'blind', name: 'Blind', shellyDeviceId: '112233445566', host: '192.0.2.2' };

async function temporaryStore(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'zepra-v2-monitor-'));
  const files = new Set();
  t.after(async () => {
    for (const file of files) await fs.rm(file, { force: true });
    await fs.rmdir(folder);
  });
  return { folder, async write(name, value) {
    const file = path.join(folder, name);
    files.add(file);
    await fs.writeFile(file, JSON.stringify(value));
  } };
}

test('telemetry separates transport, device and operation kind and classifies errors without returning raw details', async () => {
  let elapsed = 0;
  const telemetry = new Telemetry({ clock: () => elapsed, wallClock: () => now + elapsed });
  const timeout = new Error('Error at http://user:secret@192.0.2.1', {
    cause: Object.assign(new Error('native failure'), { code: 'UND_ERR_HEADERS_TIMEOUT' }),
  });
  const cancelled = Object.assign(new Error('user action'), { code: 'COMMAND_CANCELLED' });
  const failure = Object.assign(new Error('secret'), { rpcDiagnostic: { category: 'authentication' } });
  const operation = (duration, result, error) => async () => { elapsed += duration; if (error) throw error; return result; };
  const run = (hardware, transport, kind, fn) => telemetry.measure(hardware, transport, kind, fn);

  assert.equal(await run('a', 'http', 'read', operation(80, 'status')), 'status');
  await assert.rejects(run('a', 'http', 'read', operation(8000, null, timeout)), error => error === timeout);
  await assert.rejects(run('a', 'http', 'control', operation(40, null, failure)), error => error === failure);
  await assert.rejects(run('a', 'http', 'control', operation(10, null, cancelled)), error => error === cancelled);
  await run('a', 'websocket', 'heartbeat', operation(40));
  await run('b', 'http', 'read', operation(50));

  assert.deepEqual(telemetry.snapshot('a', 'http'), {
    requests: 3, timeouts: 1, errors: 1, averageMs: 2707, sinceAt: now, updatedAt: now + 8120,
    lastError: 'authentication',
    byKind: {
      read: { requests: 2, timeouts: 1, errors: 0, averageMs: 4040 },
      control: { requests: 1, timeouts: 0, errors: 1, averageMs: 40 },
    },
  });
  assert.deepEqual(telemetry.snapshot('a', 'websocket').byKind.heartbeat,
    { requests: 1, timeouts: 0, errors: 0, averageMs: 40 });
  assert.equal(telemetry.snapshot('b', 'http').requests, 1);
  assert.equal(telemetry.snapshot('b', 'matter').averageMs, null);
});

test('monitor uses the existing HTTP status with V2 counters, without a beta role or another device at the same address', async t => {
  const store = await temporaryStore(t);
  await store.write('shelly-universal-status.json', {
    version: 1, maxAge: 30000,
    devices: [{ target: target(light), online: true, lastSuccessAt: now - 1000,
      readings: [{ component: 'light:0', values: { On: false, Brightness: 30, private: 'secret' } }] }],
  });
  await store.write(STATUS_FILE, { devices: [{ id: blind.id, connectionHost: blind.host,
    connectionIdentity: blind.shellyDeviceId, online: true, checkedAt: now - 500, position: 25, slatPosition: 10 }] });
  await store.write(CONNECTIONS_FILE, { writtenAt: now, devices: [{
    hardwareId: 'aabbccddeeff', host: light.host, transport: 'http',
    metrics: { requests: 20, timeouts: 3, errors: 1, averageMs: 119, sinceAt: now - 12000, lastError: 'timeout' },
  }] });
  const [row, shade, other] = await monitor(store.folder, [
    { ...light, password: 'private-password' }, blind, { ...light, shellyDeviceId: 'ffbbccddeeff' },
  ], now);
  assert.equal(row.transport, 'http');
  assert.equal(row.status, 'online');
  assert.deepEqual(row.capabilities, ['light:0']);
  assert.deepEqual(row.values, { 'light:0.Brightness': 30, 'light:0.On': false });
  assert.equal(row.metrics.timeouts, 3);
  assert.equal(row.metrics.requests, 20);
  assert.equal(row.metrics.lastError, 'timeout');
  assert.equal(row.interruptions, null);
  assert.equal(shade.status, 'online');
  assert.deepEqual(shade.capabilities, ['cover', 'tilt']);
  assert.deepEqual(shade.values, { 'cover.current_pos': 25, 'cover.slat_pos': 10 });
  assert.equal(other.status, 'unknown');
  assert.equal(other.metrics.requests, 0);
  assert.doesNotMatch(JSON.stringify(row), /secret|private-password/);
  assert.equal((await monitor(store.folder, [light], now + 40000))[0].status, 'offline');
  assert.equal((await monitor(store.folder, [{...blind, host: '192.0.2.99'}], now))[0].status, 'unknown');
  await assert.rejects(monitor(store.folder, [null]), /Invalid monitor device list/);
});

test('monitor keeps the configured transport after an outage and reflects an explicit disabled transport', async t => {
  const store = await temporaryStore(t);
  const websocket = { ...light, transport: 'websocket' };
  const matter = { ...blind, transport: 'matter' };
  await store.write('shelly-universal-status.json', {
    version: 1, maxAge: 30000, devices: [{ target: target(light), online: true, lastSuccessAt: now - 500 }],
  });
  await store.write(STATUS_FILE, { devices: [{ id: blind.id, online: true, checkedAt: now - 500 }] });
  await store.write(CONNECTIONS_FILE, { writtenAt: now, devices: [{
    hardwareId: 'aabbccddeeff', host: light.host, transport: 'websocket', connected: true, lastContactAt: now - 10000, updatedAt: now - 95000,
    capabilities: ['light:0'], values: { 'light:0.brightness': 40, token: 'secret' }, interruptions: 1,
    metrics: { requests: 7, timeouts: 2, errors: 2, lastError: 'secret' },
  }, {
    hardwareId: blind.shellyDeviceId, host: blind.host, transport: null, requestedTransport: 'matter',
    diagnostic: 'matter_capability_unavailable',
  }] });

  const [live, excluded] = await monitor(store.folder, [websocket, matter], now);
  assert.equal(live.status, 'online');
  assert.equal(live.updatedAt, now - 95000);
  assert.equal(live.interruptions, 1);
  assert.equal(live.metrics.lastError, null);
  assert.deepEqual(live.values, { 'light:0.brightness': 40 });
  assert.equal(excluded.transport, null);
  assert.equal(excluded.requestedTransport, 'matter');
  assert.equal(excluded.status, 'inactive');
  assert.equal(excluded.diagnostic, 'matter_capability_unavailable');
  const [offline] = await monitor(store.folder, [websocket], now + 36000);
  assert.equal(offline.status, 'offline');
  assert.equal(offline.transport, 'websocket');
  const [unavailable] = await monitor(store.folder, [{ ...light, transport: 'matter' }], now);
  assert.equal(unavailable.status, 'unknown');
  assert.equal(unavailable.transport, 'matter');
});

test('a restart retains each transport’s last measured window and reports it separately from the current one', async t => {
  const store = await temporaryStore(t);
  const hardwareId = 'aabbccddeeff';
  const window = (transport, requests, updatedAt, host = light.host, id = hardwareId) => ({
    hardwareId: id, host, transport, metrics: {
      requests, timeouts: 1, sinceAt: updatedAt - 30, updatedAt, lastError: 'private',
    },
  });
  const history = previousSession({
    history: [
      window('http', 20, now - 150),
      window('http', 10, now - 180),
      window('websocket', 4, now - 90),
      window('matter', 6, now - 75, '192.0.2.55'),
      window('matter', 5, now - 75, light.host, '112233445566'),
    ],
    devices: [
      window('http', 25, now - 50),
      window('websocket', 0, now - 45),
      window(null, 4, now - 55),
    ],
  });
  const device = { ...light, transport: 'websocket' };
  const current = { ...window('websocket', 0, now), connected: false };
  await store.write(CONNECTIONS_FILE, { writtenAt: now, devices: [current], history });
  const [row] = await monitor(store.folder, [device], now);
  assert.equal(row.metrics.requests, 0);
  assert.deepEqual(row.previousMetrics.map(({ transport, metrics }) => [transport, metrics.requests]), [
    ['http', 25], ['websocket', 4],
  ]);
  assert.equal(row.previousMetrics[1].metrics.updatedAt, now - 90);
  assert.equal(row.previousMetrics[1].metrics.lastError, null);

  current.metrics.requests = 7;
  await store.write(CONNECTIONS_FILE, { writtenAt: now, devices: [current], history });
  const [measured] = await monitor(store.folder, [device], now);
  assert.equal(measured.metrics.requests, 7);
  assert.equal(measured.previousMetrics[1].metrics.requests, 4);
});
