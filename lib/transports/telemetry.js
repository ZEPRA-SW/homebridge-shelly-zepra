'use strict';

const KINDS = ['read', 'control', 'heartbeat', 'connect'];
const CATEGORIES = new Set(['timeout', 'network', 'authentication', 'identity', 'invalid-response', 'rpc', 'other']);
const TIMEOUT_CODES = new Set([
  'ETIMEDOUT', 'SHELLY_TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT',
  'matter_connection_timeout', 'matter_pairing_no_response', 'matter_paired_connection_pending',
]);
const TIMEOUT_TYPES = new Set(['TimeoutError', 'NoResponseTimeoutError', 'RetransmissionLimitReachedError']);
const TIMEOUT_MESSAGES = new Set(['Connection timeout', 'RPC timeout; acknowledgment unknown']);
const NETWORK_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ENOTFOUND', 'EAI_AGAIN', 'SHELLY_NETWORK_ERROR']);
const CANCELLED_CODES = new Set(['COMMAND_CANCELLED', 'SCENE_CANCELLED', 'REBOOT_DEFERRED']);

function errorCategory(error) {
  const pending = [error];
  const seen = new Set();
  let category = 'other';
  while (pending.length && seen.size < 16) {
    const cause = pending.shift();
    if (!cause || typeof cause !== 'object' || seen.has(cause)) continue;
    seen.add(cause);
    if (CANCELLED_CODES.has(cause.code) || CANCELLED_CODES.has(cause.message)) return null;
    const known = cause.rpcDiagnostic?.category;
    if (known === 'timeout' || TIMEOUT_CODES.has(cause.code) || TIMEOUT_CODES.has(cause.safeCode) ||
        TIMEOUT_TYPES.has(cause.name) || TIMEOUT_TYPES.has(cause.constructor?.name) || TIMEOUT_MESSAGES.has(cause.message)) {
      category = 'timeout';
    } else if (category === 'other') {
      if (CATEGORIES.has(known)) category = known;
      else if (NETWORK_CODES.has(cause.code)) category = 'network';
      else if (cause.code === 'SHELLY_ID_MISMATCH') category = 'identity';
      else if (cause.code === 'SHELLY_INVALID_RESPONSE') category = 'invalid-response';
      else if (Number.isInteger(cause.rpcCode)) category = 'rpc';
    }
    if (cause.cause) pending.push(cause.cause);
    if (Array.isArray(cause.errors)) pending.push(...cause.errors.slice(0, 8));
  }
  return category;
}

const counters = () => ({ requests: 0, timeouts: 0, errors: 0, totalMs: 0 });

function record(counters, duration, category) {
  counters.requests++;
  counters.totalMs += duration;
  if (category === 'timeout') counters.timeouts++;
  else if (category) counters.errors++;
}

function totals({ requests, timeouts, errors, totalMs }) {
  return { requests, timeouts, errors, averageMs: requests ? Math.round(totalMs / requests) : null };
}

class Telemetry {
  constructor({ clock = () => performance.now(), wallClock = Date.now } = {}) {
    this.clock = clock;
    this.wallClock = wallClock;
    this.devices = new Map();
    this.listeners = new Set();
    this.epoch = 0;
  }

  subscribe(handler) {
    if (typeof handler !== 'function') throw new TypeError('A sample handler is required');
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  reset() {
    this.epoch++;
    this.devices.clear();
  }

  async measure(hardwareId, transport, kind, fn, context = {}) {
    const started = this.clock();
    const sinceAt = this.wallClock();
    const epoch = this.epoch;
    // Capture only the endpoint at request start, never credentials or payloads.
    const host = typeof context.host === 'string' ? context.host : undefined;
    let category;
    try {
      return await fn();
    } catch (error) {
      category = errorCategory(error);
      throw error;
    } finally {
      if (category !== null) {
        const key = JSON.stringify([hardwareId, transport]);
        const duration = Math.max(0, this.clock() - started);
        const updatedAt = this.wallClock();
        const type = kind === 'write' ? 'control' : KINDS.includes(kind) ? kind : 'read';
        const sample = Object.freeze({ hardwareId, transport, kind: type, sinceAt, updatedAt,
          durationMs: duration, category: category ?? null, ...(host === undefined ? {} : { host }) });
        for (const listener of this.listeners) {
          try {
            // Both synchronous throws and rejected promises belong to the observer,
            // and must never turn a successful device request into a failure.
            const result = listener(sample);
            if (result && typeof result.catch === 'function') result.catch(() => {});
          } catch {}
        }
        if (epoch === this.epoch) {
        const entry = this.devices.get(key) ?? {
          counts: counters(), byKind: new Map(), sinceAt, updatedAt, lastError: null,
        };
        entry.sinceAt = Math.min(entry.sinceAt, sinceAt);
        entry.updatedAt = Math.max(entry.updatedAt, updatedAt);
        if (category) entry.lastError = category;
        const specific = entry.byKind.get(type) ?? counters();
        record(specific, duration, category);
        record(entry.counts, duration, category);
        entry.byKind.set(type, specific);
        this.devices.set(key, entry);
        }
      }
    }
  }

  snapshot(hardwareId, transport) {
    const entry = this.devices.get(JSON.stringify([hardwareId, transport]));
    return {
      ...totals(entry?.counts ?? counters()),
      sinceAt: entry?.sinceAt ?? null,
      updatedAt: entry?.updatedAt ?? null,
      lastError: entry?.lastError ?? null,
      byKind: Object.fromEntries([...(entry?.byKind ?? [])].map(([kind, counts]) => [kind, totals(counts)])),
    };
  }
}

module.exports = { Telemetry, CATEGORIES, KINDS };
