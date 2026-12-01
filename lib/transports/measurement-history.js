'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isIP } = require('node:net');
const { createGzip, createGunzip } = require('node:zlib');
const { pipeline } = require('node:stream/promises');
const { KINDS, CATEGORIES } = require('./telemetry');

const MINUTE = 60000;
const RETENTION_DAYS = 30;
const RETENTION = RETENTION_DAYS * 86400000;
const DIRECTORY = 'shelly-zepra-v2-measurements';
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl(?:\.gz)?$/;
const MAX_ROWS = 16384;
const MAX_BATCH_ROWS = 2048;
const MAX_BATCHES_PER_DAY = 10000;
const MAX_LINE_BYTES = 2 * 1024 * 1024;
const MAX_DAY_BYTES = 128 * 1024 * 1024;
const MAX_ACTIVE_BYTES = 16 * 1024 * 1024;
const TRANSPORTS = new Set(['http', 'websocket', 'matter', 'cloud']);
const minute = at => Math.floor(at / MINUTE) * MINUTE;
const day = at => new Date(at).toISOString().slice(0, 10);
const safeError = code => Object.assign(Error(code), { safeCode: code });
const integer = n => Number.isSafeInteger(n) && n >= 0;
const hostValid = value => {
  if (typeof value !== 'string' || value.length > 512 || value !== value.trim()) return false;
  try {
    const url = new URL(value.includes('://') ? value : 'http://' + value);
    return ['http:', 'https:'].includes(url.protocol) && !!isIP(url.hostname.replace(/^\[|\]$/g, '')) &&
      !url.username && !url.password && !url.search && !url.hash && url.pathname === '/';
  } catch { return false; }
};
const hardwareValid = s => typeof s === 'string' && /^[a-f\d]{12}$/.test(s);

function validateRange(payload, now = Date.now(), retentionDays = RETENTION_DAYS) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw safeError('monitor_range_invalid');
  const { from, to } = payload;
  const retention = validRetention(retentionDays) * 86400000;
  if (!integer(from) || !integer(to) || from % MINUTE || to % MINUTE || from >= to ||
      to - from > retention || from < minute(now) - retention || to > minute(now) + MINUTE) {
    throw safeError('monitor_range_invalid');
  }
  return { from, to };
}

function validRetention(days) {
  if (!Number.isInteger(days) || days < 1 || days > 90) throw safeError('monitor_retention_invalid');
  return days;
}

// Persist one aggregate per completion minute, endpoint and operation kind.
// No request, response, device state, authentication or error text is retained.
function encodeBatch(batch) {
  return JSON.stringify({ v: 1, id: batch.id, m: batch.m,
    r: [...batch.rows.values()].map(row => row.map((value, index) => index === 7 ? Math.round(value * 1000) / 1000 : value)) });
}

function decodeBatch(value) {
  if (!value || value.v !== 1 || typeof value.id !== 'string' ||
      !/^[a-f\d-]{36}$/.test(value.id) || !integer(value.m) || value.m % MINUTE ||
      !Array.isArray(value.r) || value.r.length > MAX_BATCH_ROWS) return null;
  const rows = new Map();
  for (const row of value.r) {
    if (!Array.isArray(row) || row.length !== 10 || !hardwareValid(row[0]) || !hostValid(row[1]) ||
        !TRANSPORTS.has(row[2]) || !KINDS.includes(row[3]) || !integer(row[4]) || !row[4] ||
        !integer(row[5]) || !integer(row[6]) || row[5] + row[6] > row[4] ||
        !Number.isFinite(row[7]) || row[7] < 0 || !integer(row[8]) || !integer(row[9]) ||
        row[8] > row[9] || minute(row[9]) !== value.m) return null;
    const key = JSON.stringify(row.slice(0, 4));
    if (rows.has(key)) return null;
    rows.set(key, row.slice());
  }
  return { id: value.id, m: value.m, rows };
}

async function regularFile(file) {
  const info = await fsp.lstat(file);
  if (!info.isFile() || info.isSymbolicLink()) throw safeError('monitor_archive_read_failed');
  return info;
}

async function durableJSON(file, value) {
  const temp = file + '.' + randomUUID() + '.tmp';
  let handle, created = false;
  try {
    handle = await fsp.open(temp, 'wx', 0o600);
    created = true;
    await handle.writeFile(JSON.stringify(value));
    await handle.sync();
    await handle.close(); handle = null;
    await fsp.rename(temp, file);
  } finally { await handle?.close(); if (created) await fsp.unlink(temp).catch(() => {}); }
}

// A damaged or overlong line is skipped without collecting an unbounded string.
async function* lines(file, diagnostics) {
  let source, input;
  try {
    await regularFile(file);
    source = fs.createReadStream(file, { highWaterMark: 65536 });
    input = file.endsWith('.gz') ? source.pipe(createGunzip()) : source;
    if (input !== source) source.on('error', error => input.destroy(error));
    let tail = Buffer.alloc(0), skipping = false, consumed = 0;
    for await (const chunk of input) {
      consumed += chunk.length;
      if (consumed > MAX_DAY_BYTES) throw safeError('monitor_archive_read_failed');
      let start = 0;
      for (let i = 0; i < chunk.length; i++) {
        if (chunk[i] !== 10) continue;
        if (!skipping) {
          const part = chunk.subarray(start, i);
          if (tail.length + part.length > MAX_LINE_BYTES) diagnostics.corruptLines++;
          else {
            const text = Buffer.concat([tail, part]).toString('utf8').trim();
            if (text) yield text;
          }
        }
        tail = Buffer.alloc(0); skipping = false; start = i + 1;
      }
      if (!skipping) {
        const rest = chunk.subarray(start);
        if (tail.length + rest.length > MAX_LINE_BYTES) {
          diagnostics.corruptLines++; skipping = true; tail = Buffer.alloc(0);
        } else tail = Buffer.concat([tail, rest]);
      }
    }
    // Appends always end in a newline. A final unterminated record may be torn.
    if (tail.length) diagnostics.corruptLines++;
  } catch {
    diagnostics.readFailures++;
  } finally {
    input?.destroy();
    if (source !== input) source?.destroy();
  }
}

class MeasurementHistory {
  constructor(storage, { now = Date.now, flushMs = 30000, lazy = false } = {}) {
    this.directory = storage ? path.join(storage, DIRECTORY) : null;
    this.now = now;
    this.retentionDays = RETENTION_DAYS;
    this.discardBefore = 0;
    this.availableFrom = null;
    this.availableTo = null;
    this.pending = new Map();
    this.current = new Map();
    this.rowCount = 0;
    this.droppedSamples = 0;
    this.failures = 0;
    this.corruptLines = 0;
    this.uncertain = new Set();
    this.tail = Promise.resolve();
    this.flushMs = flushMs;
    this.ready = Promise.resolve();
    if (!lazy) this.start();
  }

  start() {
    if (this.started || this.closed) return this.ready;
    this.started = true;
    this.ready = this.initialize().catch(() => { this.failures++; this.unavailable = true; });
    if (this.directory && this.flushMs > 0) {
      this.timer = setInterval(() => { void this.flush(); }, this.flushMs);
      this.timer.unref?.();
    }
    return this.ready;
  }

  async initialize() {
    if (!this.directory) return;
    await fsp.mkdir(this.directory, { recursive: true, mode: 0o700 });
    const info = await fsp.lstat(this.directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw safeError('monitor_archive_read_failed');
    try {
      const prefs = path.join(this.directory, 'preferences.json');
      if ((await regularFile(prefs)).size > 1024) throw safeError('monitor_archive_read_failed');
      const saved = JSON.parse(await fsp.readFile(prefs, 'utf8'));
      this.retentionDays = validRetention(saved.retentionDays);
      if (integer(saved.discardBefore) && saved.discardBefore % MINUTE === 0) this.discardBefore = saved.discardBefore;
    } catch (error) {
      if (error.code !== 'ENOENT') { this.failures++; this.policyUnknown = true; }
    }
    const active = path.join(this.directory, 'active.json');
    try {
      const stat = await regularFile(active);
      if (stat.size > MAX_ACTIVE_BYTES) throw safeError('monitor_archive_read_failed');
      const data = JSON.parse(await fsp.readFile(active, 'utf8'));
      if (data?.v !== 1 || !Array.isArray(data.batches) || data.batches.length > MAX_ROWS) {
        throw safeError('monitor_archive_read_failed');
      }
      this.droppedSamples += integer(data.droppedSamples) ? data.droppedSamples : 0;
      if (integer(data.discardBefore) && data.discardBefore % MINUTE === 0) this.discardBefore = Math.max(this.discardBefore, data.discardBefore);
      if ((data.availableFrom === null && data.availableTo === null) ||
          integer(data.availableFrom) && integer(data.availableTo) && data.availableFrom <= data.availableTo) {
        this.boundsLoaded = true;
        this.noteBounds(data.availableFrom, data.availableTo);
      }
      for (const value of data.batches) {
        const batch = decodeBatch(value);
        if (!batch) { this.corruptLines++; continue; }
        if (!this.policyUnknown && batch.m < minute(this.now()) - this.retentionDays * 86400000 || this.pending.has(batch.id)) continue;
        if (this.rowCount + batch.rows.size > MAX_ROWS) { this.droppedSamples++; continue; }
        this.pending.set(batch.id, batch); this.rowCount += batch.rows.size;
        this.uncertain.add(batch.id);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') this.failures++;
    }
    await this.reconcile();
    await this.cleanup();
    if (!this.boundsLoaded) await this.loadBounds();
  }

  noteBounds(from, to) {
    if (from === null || to === null) return;
    this.availableFrom = this.availableFrom === null ? from : Math.min(this.availableFrom, from);
    this.availableTo = Math.max(this.availableTo ?? 0, to);
  }

  async loadBounds() {
    const files = await this.files();
    this.availableFrom = null;
    const diagnostics = { readFailures: 0, corruptLines: 0 };
    const readBounds = async name => {
      let found = false;
      for await (const line of lines(path.join(this.directory, name), diagnostics)) {
        let batch;
        try { batch = decodeBatch(JSON.parse(line)); } catch {}
        if (!batch || day(batch.m) !== name.slice(0, 10)) { diagnostics.corruptLines++; continue; }
        if (batch.m < this.discardBefore || batch.m > minute(this.now())) continue;
        const latest = Math.max(...[...batch.rows.values()].map(row => row[9]));
        if (Number.isFinite(latest)) { this.noteBounds(batch.m, latest); found = true; }
      }
      return found;
    };
    let firstDate = null;
    for (const name of files) {
      if (firstDate !== null && name.slice(0, 10) !== firstDate) break;
      if (await readBounds(name)) firstDate = name.slice(0, 10);
    }
    if (!this.boundsLoaded) {
      let lastDate = null;
      for (const name of [...files].reverse()) {
        if (lastDate !== null && name.slice(0, 10) !== lastDate) break;
        if (await readBounds(name)) lastDate = name.slice(0, 10);
      }
    }
    for (const batch of this.pending.values()) {
      const latest = Math.max(...[...batch.rows.values()].map(row => row[9]));
      if (Number.isFinite(latest)) this.noteBounds(batch.m, latest);
    }
    this.failures += diagnostics.readFailures; this.corruptLines += diagnostics.corruptLines;
    this.boundsLoaded = true;
  }

  record(sample) {
    if (this.closed || !sample || !hardwareValid(sample.hardwareId) || !hostValid(sample.host) ||
        !TRANSPORTS.has(sample.transport) || !KINDS.includes(sample.kind) ||
        !integer(sample.sinceAt) || !integer(sample.updatedAt) || sample.sinceAt > sample.updatedAt ||
        !Number.isFinite(sample.durationMs) || sample.durationMs < 0 ||
        sample.category !== null && sample.category !== undefined && !CATEGORIES.has(sample.category)) return;
    this.start();
    const m = minute(sample.updatedAt);
    if (m < Math.max(this.discardBefore, minute(this.now()) - this.retentionDays * 86400000) || sample.updatedAt > this.now()) return;
    let batch = this.current.get(m);
    if (!batch) {
      if (this.rowCount >= MAX_ROWS) { this.droppedSamples++; return; }
      batch = { id: randomUUID(), m, rows: new Map() };
      this.current.set(m, batch); this.pending.set(batch.id, batch);
    }
    const key = JSON.stringify([sample.hardwareId, sample.host, sample.transport, sample.kind]);
    let row = batch.rows.get(key);
    if (!row) {
      if (this.rowCount >= MAX_ROWS || batch.rows.size >= MAX_BATCH_ROWS) { this.droppedSamples++; return; }
      row = [sample.hardwareId, sample.host, sample.transport, sample.kind, 0, 0, 0, 0,
        sample.sinceAt, sample.updatedAt];
      batch.rows.set(key, row); this.rowCount++;
    }
    row[4]++; row[7] += sample.durationMs;
    if (sample.category === 'timeout') row[5]++;
    else if (sample.category) row[6]++;
    row[8] = Math.min(row[8], sample.sinceAt); row[9] = Math.max(row[9], sample.updatedAt);
    this.noteBounds(m, sample.updatedAt);
  }

  async files() {
    if (!this.directory || this.unavailable) return [];
    await this.verifyDirectory();
    return (await fsp.readdir(this.directory, { withFileTypes: true }))
      .filter(entry => {
        if (!entry.isFile() || !DAY_FILE.test(entry.name)) return false;
        const at = Date.parse(entry.name.slice(0, 10) + 'T00:00:00Z');
        return Number.isFinite(at) && day(at) === entry.name.slice(0, 10);
      })
      .map(entry => entry.name).sort();
  }

  async verifyDirectory() {
    const info = await fsp.lstat(this.directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw safeError('monitor_archive_read_failed');
  }

  async reconcile() {
    if (!this.uncertain.size) return;
    const dates = new Set([...this.pending.values()].filter(b => this.uncertain.has(b.id)).map(b => day(b.m)));
    const diagnostics = { readFailures: 0, corruptLines: 0 };
    for (const name of await this.files()) {
      if (!dates.has(name.slice(0, 10))) continue;
      for await (const line of lines(path.join(this.directory, name), diagnostics)) {
        let value;
        try { value = JSON.parse(line); } catch { diagnostics.corruptLines++; continue; }
        const batch = decodeBatch(value);
        if (!batch) { diagnostics.corruptLines++; continue; }
        if (!this.uncertain.has(batch.id)) continue;
        const pending = this.pending.get(batch.id);
        if (pending) { this.pending.delete(batch.id); this.rowCount -= pending.rows.size; }
        this.uncertain.delete(batch.id);
      }
    }
    this.corruptLines += diagnostics.corruptLines;
    this.failures += diagnostics.readFailures;
    // A read failure leaves an uncertain append untouched, preventing a replay
    // that could count a committed batch twice.
    if (!diagnostics.readFailures) this.uncertain.clear();
  }

  snapshot() {
    return { v: 1, droppedSamples: this.droppedSamples, discardBefore: this.discardBefore,
      availableFrom: this.availableFrom, availableTo: this.availableTo,
      batches: [...this.pending.values()].map(batch => JSON.parse(encodeBatch(batch))) };
  }

  flush() {
    this.start();
    const run = this.tail.catch(() => {}).then(async () => {
      await this.ready;
      if (!this.directory || this.unavailable) return;
      await this.verifyDirectory();
      await this.reconcile();
      await this.cleanup();
      const nowMinute = minute(this.now());
      for (const [m] of this.current) if (m < nowMinute) this.current.delete(m);
      // Snapshot first. A crash between append and snapshot removal is recovered
      // through stable batch IDs, without converting old aggregate windows.
      await durableJSON(path.join(this.directory, 'active.json'), this.snapshot());
      for (const batch of [...this.pending.values()]) {
        if (batch.m >= nowMinute || this.uncertain.has(batch.id)) continue;
        const file = path.join(this.directory, day(batch.m) + '.jsonl');
        let handle;
        try {
          await regularFile(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
          handle = await fsp.open(file, 'a', 0o600);
          await handle.writeFile('\n' + encodeBatch(batch) + '\n');
          await handle.sync();
          this.pending.delete(batch.id); this.rowCount -= batch.rows.size;
        } catch (error) {
          this.uncertain.add(batch.id);
          throw error;
        } finally { await handle?.close(); }
      }
      await durableJSON(path.join(this.directory, 'active.json'), this.snapshot());
      await this.compress();
    });
    this.tail = run.catch(() => { this.failures++; });
    return this.tail;
  }

  async cleanup() {
    // Unknown preferences must never authorize deleting a formerly valid
    // 31..90-day archive on a guessed 30-day default.
    if (this.policyUnknown) return;
    const cutoff = Math.max(this.discardBefore, minute(this.now()) - this.retentionDays * 86400000);
    this.discardBefore = cutoff;
    if (this.availableTo !== null && this.availableTo < cutoff) { this.availableFrom = null; this.availableTo = null; }
    else if (this.availableFrom !== null && this.availableFrom < cutoff) {
      this.availableFrom = null; this.boundsLoaded = false;
    }
    for (const [id, batch] of this.pending) if (batch.m < cutoff) {
      this.pending.delete(id); this.rowCount -= batch.rows.size;
      if (this.current.get(batch.m) === batch) this.current.delete(batch.m);
      this.uncertain.delete(id);
    }
    // A partially retained UTC day is kept; range filters its expired minutes.
    for (const name of await this.files()) {
      const start = Date.parse(name.slice(0, 10) + 'T00:00:00Z');
      if (start + 86400000 <= cutoff) await fsp.unlink(path.join(this.directory, name));
    }
    if (!this.boundsLoaded) await this.loadBounds();
  }

  async compress() {
    const today = day(this.now());
    for (const name of await this.files()) {
      if (!name.endsWith('.jsonl') || name.slice(0, 10) >= today) continue;
      const input = path.join(this.directory, name), output = input + '.gz';
      try { await fsp.lstat(output); continue; } catch (error) { if (error.code !== 'ENOENT') throw error; }
      const temp = output + '.tmp';
      try {
        await pipeline(fs.createReadStream(input), createGzip(), fs.createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
        const handle = await fsp.open(temp, 'r+');
        try { await handle.sync(); } finally { await handle.close(); }
        await fsp.rename(temp, output);
        await fsp.unlink(input);
      } finally { await fsp.unlink(temp).catch(() => {}); }
    }
  }

  async range(payload) {
    await this.start();
    if (this.policyUnknown) throw safeError('monitor_retention_unavailable');
    const { from, to } = validateRange(payload, this.now(), this.retentionDays);
    await this.flush();
    // Serialize the read with flushes. Samples may keep arriving in the current
    // in-memory minute; take one immutable view while files remain unchanged.
    const run = this.tail.catch(() => {}).then(async () => {
      const diagnostics = { readFailures: this.failures, corruptLines: this.corruptLines,
        droppedSamples: this.droppedSamples, incomplete: false };
      const groups = new Map();
      const availableFrom = this.availableFrom, availableTo = this.availableTo === null ? null : Math.min(this.availableTo, this.now());
      const cutoff = Math.max(this.discardBefore, minute(this.now()) - this.retentionDays * 86400000);
      let currentDay, ids = new Set();
      const activeIds = new Set();
      const consume = batch => {
        if (batch.m < cutoff || batch.m > minute(this.now())) return;
        if (batch.m < from || batch.m >= to) return;
        for (const row of batch.rows.values()) {
          const key = JSON.stringify(row.slice(0, 3));
          if (!groups.has(key) && groups.size >= MAX_ROWS) { diagnostics.incomplete = true; continue; }
          const group = groups.get(key) ?? { hardwareId: row[0], host: row[1], transport: row[2],
            count: [0, 0, 0, 0], sinceAt: row[8], updatedAt: row[9], byKind: new Map() };
          const specific = group.byKind.get(row[3]) ?? [0, 0, 0, 0];
          for (let i = 0; i < 4; i++) { group.count[i] += row[i + 4]; specific[i] += row[i + 4]; }
          group.byKind.set(row[3], specific);
          group.sinceAt = Math.min(group.sinceAt, row[8]); group.updatedAt = Math.max(group.updatedAt, row[9]);
          groups.set(key, group);
        }
      };
      try {
        for (const name of await this.files()) {
          const date = name.slice(0, 10);
          const dateAt = Date.parse(date + 'T00:00:00Z');
          if (dateAt >= to || dateAt + 86400000 <= from) continue;
          if (date !== currentDay) { currentDay = date; ids = new Set(); }
          for await (const line of lines(path.join(this.directory, name), diagnostics)) {
            let batch;
            try { batch = decodeBatch(JSON.parse(line)); } catch {}
            if (!batch || day(batch.m) !== date) { diagnostics.corruptLines++; continue; }
            if (ids.has(batch.id)) continue;
            if (ids.size >= MAX_BATCHES_PER_DAY) { diagnostics.incomplete = true; break; }
            ids.add(batch.id);
            if (this.pending.has(batch.id)) activeIds.add(batch.id);
            consume(batch);
          }
        }
      } catch { diagnostics.readFailures++; }
      for (const batch of this.pending.values()) if (!activeIds.has(batch.id)) consume(batch);
      const totals = c => ({ requests: c[0], timeouts: c[1], errors: c[2], averageMs: c[0] ? Math.round(c[3] / c[0]) : null });
      diagnostics.incomplete ||= !!(diagnostics.readFailures || diagnostics.corruptLines || diagnostics.droppedSamples);
      return { from, to, availableFrom, availableTo, retentionDays: this.retentionDays, resolutionMs: MINUTE,
        measurements: [...groups.values()].map(group => ({ hardwareId: group.hardwareId, host: group.host,
          transport: group.transport, metrics: { ...totals(group.count), sinceAt: group.sinceAt, updatedAt: group.updatedAt,
            byKind: Object.fromEntries([...group.byKind].map(([kind, counts]) => [kind, totals(counts)])) } })),
        metadata: diagnostics };
    });
    this.tail = run.catch(() => {});
    return run;
  }

  async info() {
    await this.start();
    if (this.policyUnknown) return { retentionDays: null, resolutionMs: MINUTE,
      availableFrom: this.availableFrom, availableTo: this.availableTo === null ? null : Math.min(this.availableTo, this.now()),
      metadata: { readFailures: this.failures, corruptLines: this.corruptLines,
        droppedSamples: this.droppedSamples, incomplete: true, policyUnknown: true } };
    const end = minute(this.now());
    const report = await this.range({ from: end - MINUTE, to: end });
    let archiveBytes = 0;
    try {
      for (const name of [...await this.files(), 'active.json', 'preferences.json']) {
        try { archiveBytes += (await regularFile(path.join(this.directory, name))).size; }
        catch (error) { if (error.code !== 'ENOENT') report.metadata.readFailures++; }
      }
    } catch { report.metadata.readFailures++; }
    return { retentionDays: this.retentionDays, resolutionMs: MINUTE,
      availableFrom: report.availableFrom, availableTo: report.availableTo, archiveBytes, metadata: report.metadata };
  }

  async setRetentionDays(days) {
    validRetention(days);
    await this.start();
    const run = this.tail.catch(() => {}).then(async () => {
      if (!this.directory || this.unavailable) throw safeError('monitor_archive_save_failed');
      const file = path.join(this.directory, 'preferences.json');
      try {
        await this.verifyDirectory();
        const discardBefore = Math.max(this.discardBefore, minute(this.now()) - days * 86400000);
        await durableJSON(file, { v: 1, retentionDays: days, discardBefore });
        const saved = JSON.parse(await fsp.readFile(file, 'utf8'));
        if (saved.v !== 1 || saved.retentionDays !== days || saved.discardBefore !== discardBefore) throw safeError('monitor_archive_save_failed');
        this.discardBefore = discardBefore;
      } catch { throw safeError('monitor_archive_save_failed'); }
      this.retentionDays = days;
      this.policyUnknown = false;
      await this.cleanup();
      await durableJSON(path.join(this.directory, 'active.json'), this.snapshot());
      return { retentionDays: days, resolutionMs: MINUTE };
    });
    this.tail = run.catch(() => {});
    await run;
    return this.info();
  }

  async close() {
    clearInterval(this.timer);
    this.closed = true;
    if (!this.started) return;
    await this.flush();
  }
}

module.exports = { MeasurementHistory, validateRange, encodeBatch, MINUTE, RETENTION_DAYS, RETENTION, DIRECTORY };
