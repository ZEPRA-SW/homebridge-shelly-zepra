'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { gzipSync } = require('node:zlib');
const { Telemetry } = require('../lib/transports/telemetry');
const { MeasurementHistory, validateRange, MINUTE, DIRECTORY } = require('../lib/transports/measurement-history');
const { Connections, CONNECTIONS } = require('../lib/transports/connections');

const DAY = 86400000;
const BASE = Date.parse('2026-12-01T12:00:00Z');
const device = { id: 'one', name: 'One', host: '192.0.2.1', shellyDeviceId: '112233445566' };
const config = { devices: [device], shading: { devices: [] } };
const sample = (at, extra = {}) => ({ hardwareId: device.shellyDeviceId, host: device.host,
  transport: 'http', kind: 'read', sinceAt: at - 40, updatedAt: at, durationMs: 40, category: null, ...extra });
async function setup(t, at = BASE + MINUTE * 2 + 30000) {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'zepra-measurements-'));
  const clock = { now: at };
  const history = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 });
  await history.ready;
  t.after(async () => { await history.close(); assert.equal(path.dirname(storage), os.tmpdir()); await fs.rm(storage, { recursive: true, force: true }); });
  return { storage, history, clock, directory: path.join(storage, DIRECTORY),
    range: (from = BASE, to = BASE + MINUTE * 2) => history.range({ from, to }) };
}
const deferred = () => { let resolve, reject; const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; }); return { promise, resolve, reject }; };

test('sample subscribers receive only fixed measurement metadata; failures cannot alter device success or failure', async () => {
  let at = BASE;
  const telemetry = new Telemetry({ clock: () => at, wallClock: () => at });
  const samples = [];
  telemetry.subscribe(() => { throw Error('subscriber'); });
  telemetry.subscribe(async () => { throw Error('async subscriber'); });
  const off = telemetry.subscribe(value => samples.push(value));
  const context = { host: device.host, password: 'SECRET', payload: { sensitive: true } };
  assert.equal(await telemetry.measure('112233445566', 'http', 'read', async () => { at += 23; return 'unchanged'; }, context), 'unchanged');
  const error = Object.assign(Error('private raw message'), { code: 'ETIMEDOUT', password: 'SECRET' });
  await assert.rejects(telemetry.measure('112233445566', 'http', 'control', async () => { at += 8000; throw error; }, context), value => value === error);
  assert.deepEqual(Object.keys(samples[0]).sort(), ['hardwareId', 'transport', 'kind', 'sinceAt', 'updatedAt', 'durationMs', 'category', 'host'].sort());
  assert.equal(samples[0].durationMs, 23); assert.equal(samples[1].category, 'timeout');
  assert.equal(JSON.stringify(samples).includes('SECRET'), false); assert.ok(Object.isFrozen(samples[0]));
  off(); await telemetry.measure('112233445566', 'http', 'read', async () => {}); assert.equal(samples.length, 2);
});

test('reset isolates old inflight completions while their success and error still reach subscribers', async () => {
  const telemetry = new Telemetry(), values = [];
  telemetry.subscribe(value => values.push(value));
  const first = deferred(), second = deferred();
  const a = telemetry.measure('a', 'http', 'read', () => first.promise);
  const b = telemetry.measure('a', 'http', 'control', () => second.promise);
  telemetry.reset();
  first.resolve('same-result'); const error = Object.assign(Error('timeout'), { code: 'ETIMEDOUT' }); second.reject(error);
  assert.equal(await a, 'same-result'); await assert.rejects(b, value => value === error);
  assert.equal(values.length, 2); assert.equal(telemetry.snapshot('a', 'http').requests, 0);
  await telemetry.measure('a', 'http', 'read', async () => {}); assert.equal(telemetry.snapshot('a', 'http').requests, 1);
});

test('minute archive uses completion, preserves real start, host, transport, kind and weighted average without payloads', async t => {
  const { history, range, directory } = await setup(t);
  history.record(sample(BASE + 50, { sinceAt: BASE - MINUTE, durationMs: 60050 }));
  history.record(sample(BASE + 100, { category: 'timeout', durationMs: 8000 }));
  history.record(sample(BASE + 200, { kind: 'control', category: 'rpc', durationMs: 10 }));
  history.record(sample(BASE + MINUTE + 200, { transport: 'websocket', kind: 'heartbeat', durationMs: 80 }));
  history.record(sample(BASE + MINUTE + 300, { host: 'https://192.0.2.1:8443' }));
  history.record(sample(BASE + MINUTE + 400, { hardwareId: 'ffeeddccbbaa' }));
  const report = await range();
  assert.equal(report.measurements.length, 4);
  const http = report.measurements.find(row => row.transport === 'http' && row.host === device.host && row.hardwareId === device.shellyDeviceId).metrics;
  assert.equal(http.requests, 3); assert.equal(http.timeouts, 1); assert.equal(http.errors, 1);
  assert.equal(http.averageMs, Math.round(68060 / 3)); assert.equal(http.sinceAt, BASE - MINUTE);
  assert.equal(http.byKind.read.requests, 2); assert.equal(http.byKind.control.errors, 1);
  const after = await range(BASE + MINUTE, BASE + MINUTE * 2); assert.equal(after.measurements.length, 3);
  const disk = await fs.readFile(path.join(directory, '2026-12-01.jsonl'), 'utf8');
  assert.ok(disk.includes('"r":[')); assert.equal(disk.includes('payload'), false);
  assert.equal(disk.trim().split('\n').filter(Boolean).length, 2);
});

test('active-minute snapshots restart exactly once and ongoing counters do not rewrite daily archives', async t => {
  const { storage, history, clock, directory } = await setup(t, BASE + 30000);
  history.record(sample(BASE + 100)); await history.flush();
  assert.deepEqual((await fs.readdir(directory)).filter(x => x.endsWith('.jsonl')), []);
  await history.close();
  const next = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 }); await next.ready;
  next.record(sample(BASE + 200)); await next.flush();
  clock.now = BASE + MINUTE + 30000;
  const report = await next.range({ from: BASE, to: BASE + MINUTE });
  assert.equal(report.measurements[0].metrics.requests, 2);
  const file = path.join(directory, '2026-12-01.jsonl'); const old = await fs.readFile(file, 'utf8');
  next.record(sample(BASE + MINUTE + 100)); await next.flush();
  assert.equal(await fs.readFile(file, 'utf8'), old);
  await next.close();
});

test('restart after append-before-snapshot cleanup reconciles stable batch IDs without double counting', async t => {
  const { storage, history, clock, directory } = await setup(t, BASE + 30000);
  history.record(sample(BASE + 100)); await history.flush();
  const residue = await fs.readFile(path.join(directory, 'active.json'));
  clock.now += MINUTE; await history.flush(); await history.close();
  await fs.writeFile(path.join(directory, 'active.json'), residue);
  const restarted = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 }); await restarted.ready;
  const report = await restarted.range({ from: BASE, to: BASE + MINUTE });
  assert.equal(report.measurements[0].metrics.requests, 1); assert.equal(restarted.pending.size, 0);
  await restarted.close();
});

test('daily compression and duplicated compressed/uncompressed crash remnants count once', async t => {
  const { history, clock, directory } = await setup(t);
  history.record(sample(BASE + 100)); await history.flush();
  const file = path.join(directory, '2026-12-01.jsonl'), raw = await fs.readFile(file);
  clock.now = BASE + DAY; await history.flush();
  assert.equal(await fs.readFile(file).then(() => true, () => false), false);
  assert.ok((await fs.readFile(file + '.gz')).length < raw.length);
  await fs.writeFile(file, raw);
  const report = await history.range({ from: BASE, to: BASE + MINUTE });
  assert.equal(report.measurements[0].metrics.requests, 1);
});

test('truncated/invalid lines and broken gzip expose quality failures while valid records remain readable', async t => {
  const { history, range, directory } = await setup(t);
  history.record(sample(BASE + 100)); await history.flush();
  await fs.appendFile(path.join(directory, '2026-12-01.jsonl'), '\nnot-json\n{"v":');
  await fs.writeFile(path.join(directory, '2026-11-30.jsonl.gz'), Buffer.from('not gzip'));
  const report = await range(BASE - DAY, BASE + MINUTE * 2); assert.equal(report.measurements[0].metrics.requests, 1);
  assert.ok(report.metadata.corruptLines >= 2); assert.ok(report.metadata.readFailures >= 1); assert.equal(report.metadata.incomplete, true);
  history.record(sample(BASE + MINUTE + 100)); await history.flush();
  const next = await range(); assert.equal(next.measurements[0].metrics.requests, 2);
});

test('archive write failure is explicit; measured requests and in-memory aggregates remain usable', async t => {
  const { history, range, directory } = await setup(t);
  history.record(sample(BASE + 100)); await fs.mkdir(path.join(directory, 'active.json'));
  const report = await range(); assert.equal(report.measurements[0].metrics.requests, 1);
  assert.ok(report.metadata.readFailures >= 1); assert.equal(report.metadata.incomplete, true);
  await fs.rmdir(path.join(directory, 'active.json'));
  const repaired = await range(); assert.equal(repaired.measurements[0].metrics.requests, 1);
});

test('cleanup retains partial UTC day and deletes only exact valid internal day filenames', async t => {
  const { history, clock, directory } = await setup(t);
  const old = '2026-10-01.jsonl';
  await fs.writeFile(path.join(directory, old), '');
  await fs.writeFile(path.join(directory, '2026-10-01.jsonl.backup'), 'keep');
  await fs.writeFile(path.join(directory, '2026-99-99.jsonl'), 'keep');
  const outside = path.join(path.dirname(directory), '2026-10-01.jsonl'); await fs.writeFile(outside, 'outside');
  await fs.writeFile(path.join(directory, '2026-11-01.jsonl'), '');
  await history.cleanup();
  assert.equal(await fs.stat(path.join(directory, old)).then(() => true, () => false), false);
  assert.equal(await fs.readFile(outside, 'utf8'), 'outside');
  assert.equal(await fs.readFile(path.join(directory, '2026-10-01.jsonl.backup'), 'utf8'), 'keep');
  assert.equal(await fs.readFile(path.join(directory, '2026-99-99.jsonl'), 'utf8'), 'keep');
  assert.ok(await fs.stat(path.join(directory, '2026-11-01.jsonl')));
  clock.now += DAY; await history.cleanup();
  assert.equal(await fs.stat(path.join(directory, '2026-11-01.jsonl')).then(() => true, () => false), false);
});

test('strict range and retention reject invalid numbers, future minutes and out-of-policy spans', async t => {
  const { history } = await setup(t);
  for (const payload of [null, {}, { from: '1', to: BASE }, { from: BASE + 1, to: BASE + MINUTE },
    { from: BASE, to: BASE }, { from: BASE, to: BASE + MINUTE * 4 }, { from: BASE - 31 * DAY, to: BASE }]) {
    assert.throws(() => validateRange(payload, BASE + 2 * MINUTE), { safeCode: 'monitor_range_invalid' });
  }
  assert.deepEqual(validateRange({ from: BASE - 60 * DAY, to: BASE }, BASE, 90), { from: BASE - 60 * DAY, to: BASE });
  for (const value of [0, 91, 1.5, '30', null, NaN, Infinity]) {
    await assert.rejects(history.setRetentionDays(value), { safeCode: 'monitor_retention_invalid' });
  }
});

test('retention changes persist without restart; shortening removes old days and extending cannot recreate them', async t => {
  const { history, clock, storage, directory } = await setup(t);
  history.record(sample(BASE - 5 * DAY + 100)); history.record(sample(BASE + 100)); await history.flush();
  assert.equal((await history.info()).retentionDays, 30);
  await history.setRetentionDays(1);
  assert.equal(history.retentionDays, 1);
  assert.equal((await fs.readdir(directory)).some(name => name.startsWith('2026-11-26')), false);
  await history.setRetentionDays(60); await history.close();
  const restarted = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 }); await restarted.ready;
  assert.equal((await restarted.info()).retentionDays, 60);
  const report = await restarted.range({ from: BASE - 10 * DAY, to: BASE + MINUTE });
  assert.equal(report.measurements[0].metrics.requests, 1); assert.equal(report.availableFrom, BASE);
  await restarted.close();
});

test('retention preferences must be durably saved before destructive cleanup starts', async t => {
  const { history, directory } = await setup(t);
  history.record(sample(BASE - 5 * DAY + 100)); await history.flush();
  await fs.mkdir(path.join(directory, 'preferences.json'));
  await assert.rejects(history.setRetentionDays(1), { safeCode: 'monitor_archive_save_failed' });
  assert.equal(history.retentionDays, 30);
  assert.ok((await fs.readdir(directory)).some(name => name.startsWith('2026-11-26')));
  await fs.rmdir(path.join(directory, 'preferences.json'));
});

test('corrupt preferences never delete 60-day history previously allowed by a 90-day policy', async t => {
  const { storage, history, clock, directory } = await setup(t);
  await history.close();
  // Simulate an existing installation that selected 90 days before collecting.
  await fs.unlink(path.join(directory, 'active.json'));
  await fs.writeFile(path.join(directory, 'preferences.json'), JSON.stringify({ v: 1, retentionDays: 90, discardBefore: BASE - 90 * DAY }));
  const prior = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 }); await prior.ready;
  prior.record(sample(BASE - 60 * DAY + 100)); await prior.flush();
  prior.record(sample(BASE - 61 * DAY + 100));
  const activeResidue = prior.snapshot(); await prior.close();
  for (const name of (await fs.readdir(directory)).filter(name => /^2026-10-01\.jsonl(?:\.gz)?$/.test(name))) await fs.unlink(path.join(directory, name));
  await fs.writeFile(path.join(directory, 'active.json'), JSON.stringify(activeResidue));
  const oldNames = (await fs.readdir(directory)).filter(name => name.startsWith('2026-10-02'));
  assert.ok(oldNames.length);
  await fs.writeFile(path.join(directory, 'preferences.json'), '{broken');
  const restarted = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 }); await restarted.ready;
  assert.equal(restarted.pending.size, 1, 'unknown policy retains old active crash-residue batches');
  const info = await restarted.info(); assert.equal(info.retentionDays, null); assert.equal(info.metadata.policyUnknown, true);
  await restarted.flush();
  assert.deepEqual((await fs.readdir(directory)).filter(name => name.startsWith('2026-10-02')), oldNames);
  await assert.rejects(restarted.range({ from: BASE - 70 * DAY, to: BASE }), { safeCode: 'monitor_retention_unavailable' });
  await restarted.setRetentionDays(90);
  assert.equal((await restarted.range({ from: BASE - 70 * DAY, to: BASE })).measurements[0].metrics.requests, 2);
  await restarted.close();
});

test('shorten then extend cannot resurrect older minutes in a physically retained partial UTC day', async t => {
  const { history, storage, clock } = await setup(t);
  history.record(sample(BASE - DAY - MINUTE)); history.record(sample(BASE + 100)); await history.flush();
  await history.setRetentionDays(1); await history.setRetentionDays(90); await history.close();
  const restarted = new MeasurementHistory(storage, { now: () => clock.now, flushMs: 0 }); await restarted.ready;
  const report = await restarted.range({ from: BASE - 2 * DAY, to: BASE + MINUTE });
  assert.equal(report.measurements[0].metrics.requests, 1); assert.equal(report.availableFrom, BASE);
  await restarted.close();
});

test('archive coverage never claims future time or fine history from pre-installation aggregate counters', async t => {
  const { history, range, clock } = await setup(t, BASE + 30000);
  assert.deepEqual((await history.info()).availableFrom, null);
  history.record(sample(BASE + 100));
  const result = await range(BASE, BASE + MINUTE);
  assert.equal(result.availableFrom, BASE); assert.ok(result.availableTo <= clock.now);
  assert.equal(result.measurements[0].metrics.updatedAt, BASE + 100);
});

test('connection reset saves and verifies previous counters, leaves archive intact, excludes inflight and preserves live connection', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'zepra-reset-'));
  t.after(async () => { assert.equal(path.dirname(storage), os.tmpdir()); await fs.rm(storage, { recursive: true, force: true }); });
  const samples = [], telemetry = new Telemetry();
  const history = { record: value => samples.push(value), close: async () => {}, range: async () => ({}) };
  const connections = new Connections(storage, config, { telemetry, matterFactory: () => null, historyFactory: () => history });
  const client = connections.makeClient('devices', device, () => ({ async http() { return 'ok'; } }));
  await client.http('/rpc', { method: 'Shelly.GetStatus' });
  const adapter = { kind: 'websocket', state: {}, connected: true, interruptions: 4, capabilities: () => [], disconnect: async () => {} };
  connections.hubs.set(device.shellyDeviceId, { adapter });
  const wait = deferred(), running = telemetry.measure(device.shellyDeviceId, 'http', 'read', () => wait.promise, { host: device.host });
  const result = await connections.handle('monitor-reset'); assert.equal(result.reset, true);
  const saved = JSON.parse(await fs.readFile(path.join(storage, CONNECTIONS), 'utf8'));
  assert.equal(saved.devices[0].metrics.requests, 0); assert.equal(saved.history[0].metrics.requests, 1);
  assert.equal(telemetry.snapshot(device.shellyDeviceId, 'http').requests, 0);
  assert.equal(adapter.connected, true); assert.equal(adapter.interruptions, 4);
  wait.resolve('completed'); assert.equal(await running, 'completed');
  assert.equal(samples.length, 2); assert.equal(telemetry.snapshot(device.shellyDeviceId, 'http').requests, 0);
  await client.http('/rpc', { method: 'Shelly.GetStatus' });
  assert.equal(telemetry.snapshot(device.shellyDeviceId, 'http').requests, 1);
  await connections.close();
});

test('failed connection reset keeps live counters and previous window unchanged', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'zepra-reset-'));
  t.after(async () => { assert.equal(path.dirname(storage), os.tmpdir()); await fs.rm(storage, { recursive: true, force: true }); });
  const connections = new Connections(storage, config, { matterFactory: () => null,
    historyFactory: () => ({ record() {}, close: async () => {} }) });
  await connections.telemetry.measure(device.shellyDeviceId, 'http', 'read', async () => {});
  await fs.mkdir(path.join(storage, CONNECTIONS));
  await assert.rejects(connections.handle('monitor-reset'), { safeCode: 'monitor_reset_save_failed' });
  assert.equal(connections.telemetry.snapshot(device.shellyDeviceId, 'http').requests, 1);
  assert.deepEqual(connections.previousHistory, []); await connections.close();
});
