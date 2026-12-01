'use strict';

const DEFAULT_READ_TIMEOUT_SECONDS = 15;
const WRITE_TIMEOUT_MS = 8000;
const READ_METHODS = new Set([
  'Shelly.GetDeviceInfo', 'Shelly.GetStatus', 'Shelly.GetConfig', 'Shelly.GetComponents',
  'Sys.GetStatus', 'Matter.GetStatus', 'Matter.GetConfig',
  'Cover.GetConfig', 'Cover.GetStatus',
  'BTHomeDevice.GetKnownObjects', 'BTHomeDevice.GetConfig', 'BTHomeDevice.GetStatus',
  'BTHomeSensor.GetKnownObjects', 'BTHomeSensor.GetConfig', 'BTHomeSensor.GetStatus',
]);

function readTimeoutMs(config = {}) {
  const seconds = config.localReadTimeoutSeconds === undefined ? DEFAULT_READ_TIMEOUT_SECONDS : config.localReadTimeoutSeconds;
  if (!Number.isInteger(seconds) || seconds < 8 || seconds > 60) {
    throw new Error('Das Zeitlimit für lokale Leseabfragen muss eine ganze Zahl zwischen 8 und 60 Sekunden sein.');
  }
  return seconds * 1000;
}

function isReadMethod(method) { return READ_METHODS.has(method); }

function rpcTimeoutMs(config, method) {
  return isReadMethod(method) ? readTimeoutMs(config) : WRITE_TIMEOUT_MS;
}

function httpTimeoutMs(config, path, body) {
  // GET is not intrinsically read-only: Gen1 actuators and /reboot also use GET.
  // Only exact query-free read routes or the allowed RPC read methods receive more time.
  if (body !== undefined) {
    return path === '/rpc' ? rpcTimeoutMs(config, body?.method) : WRITE_TIMEOUT_MS;
  }
  if (typeof path !== 'string' || /[?#]/.test(path)) return WRITE_TIMEOUT_MS;
  if (['/shelly', '/status', '/settings'].includes(path)) return readTimeoutMs(config);
  return path.startsWith('/rpc/') ? rpcTimeoutMs(config, path.slice(5)) : WRITE_TIMEOUT_MS;
}

module.exports = {
  DEFAULT_READ_TIMEOUT_SECONDS, WRITE_TIMEOUT_MS, readTimeoutMs, isReadMethod,
  rpcTimeoutMs, httpTimeoutMs,
};
