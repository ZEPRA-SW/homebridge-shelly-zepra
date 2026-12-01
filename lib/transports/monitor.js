'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { readStatus, target } = require('../../engines/universal/lib/status');
const { loadStatus } = require('../../engines/shading/lib/status-store');
const { physicalId } = require('./device-session');
const { CATEGORIES, KINDS } = require('./telemetry');

const CONNECTIONS_FILE = 'shelly-zepra-v2-connections.json';
const TRANSPORTS = new Set(['http', 'websocket', 'matter', 'cloud']);
const COMPONENT = /^[a-z][a-z0-9_-]*(?::\d+)?$/i;
const VALUE_KEY = /^[a-z][a-z0-9_-]*(?::\d+)?(?:\.[a-z][a-z0-9_]*)?$/i;
const DIAGNOSTIC = /^(?:(?:matter|websocket|transport|device|connection|rpc|identity|http|cloud)_[a-z0-9_]{1,72}|timeout|network|authentication|inactive|unsupported)$/;

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const timestamp = value => Number.isFinite(value) && value > 0 ? value : null;
const endOfWindow = window => window.updatedAt ?? window.sinceAt ?? 0;
const fresh = (at, now, maxAge) => timestamp(at) !== null && Number.isFinite(maxAge) &&
  now >= at && now - at <= maxAge;
const entries = value => Array.isArray(value) ? value : [];

function identify(value) {
  try { return physicalId(value); }
  catch { return null; }
}

function counters(value) {
  const requests = count(value?.requests);
  const timeouts = Math.min(count(value?.timeouts), requests);
  const errors = Math.min(count(value?.errors), requests - timeouts);
  const mean = value?.averageMs;
  return { requests, timeouts, errors, averageMs: requests && Number.isFinite(mean) && mean >= 0 ? mean : null };
}

function metrics(value) {
  return {
    ...counters(value),
    sinceAt: timestamp(value?.sinceAt),
    updatedAt: timestamp(value?.updatedAt),
    lastError: CATEGORIES.has(value?.lastError) ? value.lastError : null,
    byKind: Object.fromEntries(KINDS.filter(kind => value?.byKind?.[kind]).map(kind => [kind, counters(value.byKind[kind])])),
  };
}

function measurementWindows(rows) {
  const windows = new Map();
  for (const row of entries(rows)) {
    const hardwareId = identify(row?.hardwareId);
    if (!hardwareId || typeof row.host !== 'string' || !row.host || !TRANSPORTS.has(row.transport)) continue;
    const window = metrics(row.metrics);
    if (!window.requests) continue;
    const key = JSON.stringify([hardwareId, row.transport]);
    const previous = windows.get(key);
    if (!previous || endOfWindow(window) >= endOfWindow(previous.metrics)) {
      windows.set(key, { hardwareId, host: row.host, transport: row.transport, metrics: window });
    }
  }
  return windows;
}

// Rotate completed windows once at process start. A session with no samples
// does not erase the last usable window for that transport.
function previousSession(snapshot) {
  const previous = measurementWindows(snapshot?.history);
  for (const [key, row] of measurementWindows(snapshot?.devices)) previous.set(key, row);
  return [...previous.values()];
}

function valuesFromStatus(record) {
  const readings = [...entries(record?.readings), ...entries(record?.measurements)];
  const values = {};
  for (const reading of readings) {
    if (!COMPONENT.test(reading?.component ?? '')) continue;
    for (const [key, value] of Object.entries(reading.values ?? {})) {
      if (typeof value === 'boolean' || Number.isFinite(value)) values[reading.component + '.' + key] = value;
    }
  }
  if (Number.isFinite(record?.position)) values['cover.current_pos'] = record.position;
  if (Number.isFinite(record?.slatPosition)) values['cover.slat_pos'] = record.slatPosition;
  return filterValues(values);
}

function filterValues(values) {
  return Object.fromEntries(Object.entries(values ?? {}).filter(([key, value]) =>
    VALUE_KEY.test(key) && (typeof value === 'boolean' || Number.isFinite(value))));
}

function legacyRecord(device, general, shading, hardwareId) {
  if (device.area !== 'shading') return general.devices.find(row => row.target === target(device));
  return shading.find(row => {
    const host = row.connectionHost ?? row.betaHost;
    const identity = row.connectionIdentity ?? row.betaIdentity;
    return row.id === device.id && (host === undefined || host === (device.host ?? device.cloudServer)) &&
      (identity === undefined || (device.connection === 'cloud'
        ? String(identity) === String(device.cloudDeviceId)
        : hardwareId !== null && identify(identity) === hardwareId));
  });
}

async function readSnapshot(storage) {
  try {
    const filename = path.join(storage, CONNECTIONS_FILE);
    if ((await fs.stat(filename)).size > 2 * 1024 * 1024) return {};
    const data = JSON.parse(await fs.readFile(filename, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch { return {}; }
}

function matchingDevice(snapshot, device, hardwareId, requestedTransport) {
  if (!hardwareId) return undefined;
  return entries(snapshot.devices).find(row => row?.hardwareId === hardwareId && row.host === device.host &&
    (row.transport === null || TRANSPORTS.has(row.transport)) &&
    (row.requestedTransport ?? row.transport ?? requestedTransport) === requestedTransport);
}

function liveStatus(record, writtenAt, now) {
  if (record.transport === null) return 'inactive';
  if (!record.connected || !fresh(writtenAt, now, 35000)) return 'offline';
  if (record.transport === 'websocket' && !fresh(record.lastContactAt ?? record.updatedAt, now, 90000)) return 'offline';
  return 'online';
}

// Reads only the status files the running instance already writes.
async function monitor(storage, targets = [], now = Date.now()) {
  if (!Array.isArray(targets) || targets.length > 100 || targets.some(d => !d || typeof d !== 'object')) {
    throw Error('Invalid monitor device list');
  }
  const [general, shading, snapshot] = await Promise.all([readStatus(storage), loadStatus(storage), readSnapshot(storage)]);
  const history = [...measurementWindows(snapshot.history).values()];
  return targets.map(device => {
    const hardwareId = identify(device.shellyDeviceId);
    const requestedTransport = device.connection === 'cloud' ? 'cloud' : TRANSPORTS.has(device.transport) ? device.transport : 'http';
    const record = matchingDevice(snapshot, device, hardwareId, requestedTransport);
    const info = {
      id: device.id, hardwareId, name: String(device.name ?? device.id ?? ''), requestedTransport,
      diagnostic: typeof record?.diagnostic === 'string' && DIAGNOSTIC.test(record.diagnostic) ? record.diagnostic : null,
      metrics: metrics(record?.metrics),
      previousMetrics: history.filter(row => row.hardwareId === hardwareId && row.host === device.host)
        .map(({ transport, metrics }) => ({ transport, metrics }))
        .sort((left, right) => left.transport.localeCompare(right.transport)),
    };
    if (record && (record.transport === null || typeof record.connected === 'boolean' ||
        ['websocket', 'matter'].includes(record.transport))) {
      return {
        ...info, transport: record.transport, status: liveStatus(record, snapshot.writtenAt, now),
        updatedAt: timestamp(record.updatedAt), lastContactAt: timestamp(record.lastContactAt),
        capabilities: entries(record.capabilities).filter(value => typeof value === 'string' && COMPONENT.test(value)),
        interruptions: Number.isSafeInteger(record.interruptions) && record.interruptions >= 0 ? record.interruptions : null,
        values: filterValues(record.values),
      };
    }
    const transport = record?.transport ?? requestedTransport;
    const existing = ['http', 'cloud'].includes(transport) ? legacyRecord(device, general, shading, hardwareId) : null;
    const updatedAt = timestamp(device.area === 'shading' ? existing?.checkedAt : existing?.lastSuccessAt);
    const maxAge = device.area === 'shading' ? 120000 : general.maxAge;
    const status = typeof existing?.online !== 'boolean' ? 'unknown' : existing.online && fresh(updatedAt, now, maxAge) ? 'online' : 'offline';
    const capabilities = [...entries(existing?.readings), ...entries(existing?.measurements)]
      .map(reading => reading?.component).filter(value => typeof value === 'string' && COMPONENT.test(value));
    if (Number.isFinite(existing?.position)) capabilities.push('cover');
    if (Number.isFinite(existing?.slatPosition)) capabilities.push('tilt');
    return {
      ...info, transport, status, updatedAt, lastContactAt: updatedAt,
      capabilities: [...new Set(capabilities)], values: status === 'online' ? valuesFromStatus(existing) : {}, interruptions: null,
    };
  });
}

module.exports = { monitor, CONNECTIONS_FILE, previousSession };
