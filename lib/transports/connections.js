'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('../../engines/universal/lib/client');
const { get: getModel } = require('../../homebridge-ui/public/devices/models');
const { isDedicated } = require('./bridge-context');
const { physicalId } = require('./device-session');
const { MatterController, MatterTransport, safeError } = require('./matter');
const { MatterHub, MatterCoverClient, MatterDeviceClient } = require('./matter-clients');
const { PilotServer } = require('./pilot-ipc');
const { atomicJSON } = require('./storage');
const { CONNECTIONS_FILE: CONNECTIONS, previousSession } = require('./monitor');
const { Telemetry } = require('./telemetry');
const { MeasurementHistory } = require('./measurement-history');
const { buildReport } = require('./monitor-report');
const { MUTATIONS, WebSocketTransport } = require('./websocket');
const { WebSocketHub, WebSocketCoverClient, WebSocketDeviceClient } = require('./websocket-clients');
const {readTimeoutMs}=require('../local-read-timeout');

const EVIDENCE = 'shelly-zepra-v2-device-evidence.json';
const MATTER_MAP = 'shelly-zepra-v2-matter-controller/device-map.json';

function readObject(storage, file) {
  if (!storage) return {};
  try {
    const value = JSON.parse(fs.readFileSync(path.join(storage, file), 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function requestedTransport(device) {
  if (device.connection === 'cloud') return 'cloud';
  return device.transport || 'http';
}

function matterEligible(device, area) {
  if (device.connection === 'cloud' || device.generation === 'gen1' || device.bthome?.length || device.addons?.length ||
      device.virtualComponents?.some(item => item.enabled !== false) ||
      device.inputs?.some(input => input.enabled === true)) return false;
  if (area === 'shading') return true;
  const channels = (device.channels ?? []).filter(channel => channel.enabled !== false);
  const model = getModel(device.modelId);
  return channels.length === 1 && /^switch:\d+$/.test(channels[0].component) &&
    ['switch', 'light', 'outlet'].includes(channels[0].type ?? 'switch') &&
    !device.energy && !device.thermostat && !device.nativeSensors && !model?.energy && !model?.meter;
}

function matterReadiness(device, area, proof) {
  if (!matterEligible(device, area)) return 'matter_features_incompatible';
  if (!proof?.matterPaired || !proof.matterEnabled || proof.host !== device.host) return 'matter_setup_required';
  const endpoints = (proof.matterEndpoints ?? []).filter(endpoint => area === 'shading' ? endpoint.cover : endpoint.onOff);
  const selected = device.matterEndpoint ?? (endpoints.length === 1 ? endpoints[0].endpoint : undefined);
  const capability = endpoints.find(endpoint => endpoint.endpoint === selected);
  if (!capability) return 'matter_endpoint_selection_required';
  if (area === 'devices') return capability.onOffVerified ? null : 'matter_status_unavailable';
  if (!capability.liftVerified) return 'matter_status_unavailable';
  if (device.deviceType === 'roller' || capability.tiltVerified) return null;
  if (device.windProtection || device.sunAutomation?.enabled) return 'matter_tilt_required_for_protection';
  return device.matterLiftOnly === true ? null : 'matter_tilt_confirmation_required';
}

function localId(device) {
  try { return physicalId(device.shellyDeviceId); }
  catch { return null; }
}

function selectDevices(config) {
  return [['devices', config.devices ?? []], ['shading', config.shading?.devices ?? []]]
    .flatMap(([area, devices]) => devices.map(device => ({
      area, device, hardwareId: localId(device), requested: requestedTransport(device)
    })));
}

function measureMethod(client, method, telemetry, id, transport, kind, host) {
  const original = client[method];
  if (typeof original !== 'function') return;
  client[method] = function (...args) {
    return telemetry.measure(id, transport, kind(...args), () => original.apply(this, args), { host });
  };
}

function operationKind(method = '') {
  return typeof method === 'string' && (MUTATIONS?.has(method) || /\.(?:Set|SetConfig|Open|Close|Stop|GoToPosition|Reboot|Toggle|Trigger)$/.test(method))
    ? 'control' : 'read';
}

class Connections {
  constructor(storage, config, {
    log = console, websocketFactory = device => new WebSocketTransport(device),
    matterFactory = directory => new MatterController(directory),
    probeFactory = device => new Client(device), telemetry = new Telemetry(),
    historyFactory = directory => new MeasurementHistory(directory, { lazy: true })
  } = {}) {
    this.storage = storage;
    this.localReadTimeoutSeconds = readTimeoutMs(config) / 1000;
    this.devices = selectDevices(config);
    this.dedicated = isDedicated(config);
    this.log = log;
    this.telemetry = telemetry;
    this.matter = storage ? matterFactory(storage) : null;
    this.websocketFactory = websocketFactory;
    this.probeFactory = probeFactory;
    this.evidence = readObject(storage, EVIDENCE);
    this.mappings = readObject(storage, MATTER_MAP);
    this.hubs = new Map();
    this.jobs = new Map();
    this.inspections = new Map();
    this.previousHistory = previousSession(readObject(storage, CONNECTIONS));
    this.history = historyFactory(storage);
    this.unsubscribeSamples = this.telemetry.subscribe(sample => this.history.record(sample));
    this.interruptionBaselines = new Map();
    this.resetTail = Promise.resolve();
    this.saveTail = Promise.resolve();
    this.evidenceTail = Promise.resolve();
    for (const record of this.devices) record.diagnostic = this.selectionError(record);
  }

  selectionError(record) {
    const { requested, hardwareId, area, device } = record;
    if (requested === 'http' || requested === 'cloud') return null;
    if (!hardwareId || !['websocket', 'matter'].includes(requested)) return 'connection_transport_unavailable';
    const siblings = this.devices.filter(other => other !== record && other.hardwareId === hardwareId);
    if (siblings.some(other => other.requested !== requested || other.device.host !== device.host ||
        other.device.password !== device.password || requested === 'matter')) {
      return 'connection_conflicting_device';
    }
    if (requested === 'websocket') {
      return device.generation === 'gen1' || typeof globalThis.WebSocket !== 'function'
        ? 'connection_websocket_unavailable' : null;
    }
    if (!this.dedicated || !this.matter) return 'own_child_bridge_required';
    if (!this.mappings[hardwareId]) return 'matter_setup_required';
    return matterReadiness(device, area, this.evidence[hardwareId]);
  }

  find(area, id) {
    const record = this.devices.find(item => item.area === area && item.device.id === id);
    if (!record) throw safeError('save_and_restart_first');
    return record;
  }

  makeClient(area, device, legacyFactory) {
    const record = this.find(area, device.id);
    if (record.diagnostic) {
      const client = legacyFactory({...device,localReadTimeoutSeconds:this.localReadTimeoutSeconds});
      for (const method of ['identify', 'snapshot', 'readCover', 'snapshotComponents', 'call', 'rpc', 'write', 'reboot']) {
        if (typeof client[method] === 'function') client[method] = async () => { throw safeError(record.diagnostic); };
      }
      return client;
    }
    const { requested, hardwareId } = record;
    if (requested === 'cloud' || requested === 'http') {
      const client = legacyFactory(requested==='cloud'?device:{...device,localReadTimeoutSeconds:this.localReadTimeoutSeconds});
      if (requested === 'http' && hardwareId) {
        if (area === 'shading') measureMethod(client, 'request', this.telemetry, hardwareId, requested, operationKind, device.host);
        else measureMethod(client, 'http', this.telemetry, hardwareId, requested, (_, body) => operationKind(body?.method), device.host);
      }
      return client;
    }
    const adapterConfig = { ...device, area, transport: requested, betaMode: 'manual' };
    if(requested==='websocket')adapterConfig.localReadTimeoutSeconds=this.localReadTimeoutSeconds;
    if (requested === 'matter' && area === 'devices') {
      adapterConfig.matterComponent = device.channels.find(channel => channel.enabled !== false).component;
    }
    let entry = this.hubs.get(hardwareId);
    if (!entry) {
      const adapter = requested === 'websocket' ? this.websocketFactory(adapterConfig)
        : new MatterTransport(adapterConfig, this.matter);
      if (requested === 'websocket') {
        measureMethod(adapter, 'rpc', this.telemetry, hardwareId, requested, method =>
          method === 'Sys.GetStatus' ? 'heartbeat' : operationKind(method), device.host);
        measureMethod(adapter, 'openSocket', this.telemetry, hardwareId, requested, () => 'connect', device.host);
      } else {
        measureMethod(adapter, 'open', this.telemetry, hardwareId, requested, () => 'connect', device.host);
        measureMethod(adapter, 'executeCover', this.telemetry, hardwareId, requested, () => 'control', device.host);
        measureMethod(adapter, 'command', this.telemetry, hardwareId, requested, () => 'control', device.host);
      }
      const hub = requested === 'websocket' ? new WebSocketHub(adapter)
        : new MatterHub(adapter, () => this.evidence[hardwareId]);
      entry = { adapter, hub };
      this.hubs.set(hardwareId, entry);
      for (const event of ['status', 'connection', 'diagnostic']) adapter.on(event, () => this.queueSave());
    }
    if (requested === 'websocket') {
      return area === 'shading' ? new WebSocketCoverClient(adapterConfig, entry.hub)
        : new WebSocketDeviceClient(adapterConfig, entry.hub);
    }
    return area === 'shading' ? new MatterCoverClient(adapterConfig, entry.hub)
      : new MatterDeviceClient(adapterConfig, entry.hub);
  }

  makeMaintenanceClient(area, device, activeClient, legacyFactory) {
    const scheduled = area === 'shading' ? device.dailyReboot?.enabled : device.rebootEnabled;
    if (scheduled !== true) return undefined;
    const { diagnostic, requested } = this.find(area, device.id);
    if (diagnostic || requested === 'cloud') return undefined;
    // Matter has no Shelly restart command. The other local transports can
    // handle maintenance through their existing client.
    return requested === 'matter' ? legacyFactory({...device,localReadTimeoutSeconds:this.localReadTimeoutSeconds}) : activeClient;
  }

  runtimeDevice(area, device) {
    const record = this.find(area, device.id);
    if (area !== 'shading' || record.requested !== 'matter' || record.diagnostic || device.deviceType === 'roller') return device;
    const endpoints = this.evidence[record.hardwareId].matterEndpoints.filter(endpoint => endpoint.cover);
    const endpoint = endpoints.find(item => item.endpoint === (device.matterEndpoint ?? endpoints[0]?.endpoint));
    return endpoint?.tiltVerified ? device : { ...device, betaMatterLiftOnly: true };
  }

  async start() {
    if (!this.storage) return;
    await this.history.start?.();
    this.server = new PilotServer(this.storage, (action, payload) => this.handle(action, payload));
    await this.server.start();
    if (this.closed) {
      await this.server.close();
      return;
    }
    this.active = true;
    this.timer = setInterval(() => this.save(), 10000);
    this.timer.unref?.();
    await this.save();
  }

  controllerStatus() {
    return {
      ...this.matter?.status(), dedicated: this.dedicated,
      jobs: [...this.jobs.values()].map(({ jobId, id, area, state, error }) => ({ jobId, id, area, state, error }))
    };
  }

  async handle(action, payload = {}) {
    if (this.closed) throw safeError('controller_closed');
    if (action === 'monitor-info') return this.history.info();
    if (action === 'monitor-retention') return this.history.setRetentionDays(payload.days);
    if (action === 'monitor-reset') return this.resetMonitor();
    if (action === 'monitor-report') {
      const report = buildReport(this.devices, await this.history.range(payload));
      if (Buffer.byteLength(JSON.stringify(report), 'utf8') > 240000) throw safeError('monitor_report_too_large');
      return report;
    }
    if (action === 'virtual-controls-snapshot') {const snapshot=this.virtualControlsSnapshot?.()??[];if(Buffer.byteLength(JSON.stringify(snapshot),'utf8')>2097152)throw safeError('virtual_snapshot_too_large');return snapshot;}
    if (action === 'controller-status') return this.controllerStatus();
    if (action === 'job-status') {
      const job = this.jobs.get(payload.jobId);
      if (!job) throw safeError('job_not_found');
      return { ...job };
    }
    if (action === 'controller-start') {
      if (!this.dedicated) throw safeError('own_child_bridge_required');
      await this.matter.start();
      return this.controllerStatus();
    }
    if (!['probe', 'commission-start'].includes(action)) throw safeError('unsupported_action');
    const record = this.find(payload.area, payload.id);
    if (action === 'probe') return this.probe(record);
    if (!this.dedicated) throw safeError('own_child_bridge_required');
    if (!matterEligible(record.device, record.area)) throw safeError('matter_features_incompatible');
    if (this.devices.some(item => item !== record && item.hardwareId === record.hardwareId)) {
      throw safeError('connection_conflicting_device');
    }
    if (payload.confirmed !== true) throw safeError('confirm_selected_device');
    if (this.pairing) throw safeError('pairing_in_progress');
    const job = { jobId: randomUUID(), id: record.device.id, area: record.area, state: 'pending' };
    if (this.jobs.size >= 20) this.jobs.delete(this.jobs.keys().next().value);
    this.jobs.set(job.jobId, job);
    this.pairing = this.commission(record, payload.code).then(result => {
      job.state = 'complete';
      job.result = result;
    }, error => {
      job.state = 'failed';
      job.error = error.safeCode ?? 'matter_pairing_failed_check_fabrics';
    }).finally(() => { this.pairing = null; });
    return { jobId: job.jobId };
  }

  async probe(record, refreshPaired = true) {
    const { device, hardwareId } = record;
    if (!hardwareId || device.connection === 'cloud') throw safeError('local_device_required');
    try {
      const entry = this.hubs.get(hardwareId);
      const socket = record.requested === 'websocket' && entry?.adapter.connected ? entry.adapter : null;
      const client = socket ?? this.probeFactory({ ...device, generation: 'rpc',localReadTimeoutSeconds:this.localReadTimeoutSeconds });
      const info = socket ? await socket.rpc('Shelly.GetDeviceInfo') : await client.identify();
      if (Number(info.gen) < 2 || physicalId(info.mac ?? info.id) !== hardwareId) throw safeError('rpc_device_required');
      const read = name => socket ? socket.rpc(name) : client.http('/rpc/' + name);
      const matterStatus = await read('Matter.GetStatus').catch(() => null);
      const matterConfig = await read('Matter.GetConfig').catch(() => null);
      const firmware = String(info.ver ?? info.fw_id ?? info.fw ?? '');
      const prior = this.evidence[hardwareId];
      const retained = prior?.host === device.host && prior?.firmware === firmware ? prior : {};
      const proof = {
        ...retained, identity: device.shellyDeviceId, hardwareId, host: device.host, firmware, verifiedAt: Date.now(),
        rpcWebsocket: true, matterEligible: matterEligible(device, record.area),
        matterComponent: !!matterStatus && typeof matterStatus === 'object' &&
          ('commissionable' in matterStatus || 'num_fabrics' in matterStatus),
        matterEnabled: matterConfig?.enable === true, commissionable: matterStatus?.commissionable === true,
        matterPaired: Boolean(this.mappings[hardwareId]), info
      };
      this.evidence[hardwareId] = proof;
      await this.persistEvidence();
      if (refreshPaired && proof.matterPaired && proof.matterEnabled && this.dedicated &&
          record.requested !== 'matter') await this.inspectMatter(record);
      return proof;
    } catch (error) {
      throw error.safeCode ? error : safeError('matter_device_check_failed');
    }
  }

  async commission(record, code) {
    if (this.mappings[record.hardwareId]) throw safeError('matter_already_mapped');
    const proof = await this.probe(record, false);
    if (!proof.matterComponent || !proof.matterEnabled || !proof.commissionable) {
      throw safeError('matter_enable_or_multi_admin_window_required');
    }
    const mapping = await this.matter.commission(record.device, code, true);
    this.mappings[record.hardwareId] = mapping;
    proof.matterPaired = true;
    await this.persistEvidence();
    await this.inspectMatter(record);
    return { paired: true, capabilities: this.evidence[record.hardwareId].matterEndpoints };
  }

  inspectMatter(record) {
    const id = record.hardwareId;
    if (this.inspections.has(id)) return this.inspections.get(id);
    const reading = this.readMatterCapabilities(record).finally(() => this.inspections.delete(id));
    this.inspections.set(id, reading);
    return reading;
  }

  async readMatterCapabilities(record) {
    const { device, area, hardwareId } = record;
    const settings = { ...device, area, betaMode: 'observe' };
    const adapter = new MatterTransport(settings, this.matter);
    try {
      await adapter.connect();
      const endpoints = adapter.describeEndpoints().map(endpoint => {
        adapter.config = { ...settings, matterEndpoint: endpoint.endpoint };
        try {
          if (area === 'shading' && endpoint.cover) {
            const cover = adapter.coverState();
            return { ...endpoint, liftVerified: typeof cover.current_pos === 'number',
              tiltVerified: typeof cover.slat_pos === 'number' };
          }
          if (area === 'devices' && endpoint.onOff) {
            const { cluster } = adapter.output();
            return { ...endpoint, onOffVerified: typeof cluster.getOnOffAttributeFromCache?.() === 'boolean' };
          }
        } catch {}
        return endpoint;
      });
      const eligible = endpoints.filter(endpoint => area === 'shading' ? endpoint.cover : endpoint.onOff);
      const selected = eligible.find(endpoint => endpoint.endpoint ===
        (device.matterEndpoint ?? (eligible.length === 1 ? eligible[0].endpoint : undefined)));
      Object.assign(this.evidence[hardwareId], {
        matterEndpoints: endpoints,
        matterLiftVerified: selected?.liftVerified === true,
        matterTiltVerified: selected?.tiltVerified === true,
        matterOnOffVerified: selected?.onOffVerified === true,
      });
      await this.persistEvidence();
    } catch {
      throw safeError('matter_paired_connection_pending');
    } finally {
      await adapter.disconnect().catch(() => {});
    }
  }

  persistEvidence() {
    this.evidenceTail = this.evidenceTail.catch(() => {})
      .then(() => atomicJSON(path.join(this.storage, EVIDENCE), this.evidence));
    return this.evidenceTail;
  }

  queueSave() {
    if (!this.active || this.closed || this.pendingSave) return;
    this.pendingSave = setTimeout(() => {
      this.pendingSave = null;
      void this.save();
    }, 1000);
    this.pendingSave.unref?.();
  }

  captureState() {
    const devices = this.devices.filter(row => row.hardwareId && row.requested !== 'cloud').map(record => {
      const { device, hardwareId, requested, diagnostic } = record;
      const adapter = diagnostic ? null : this.hubs.get(hardwareId)?.adapter;
      const metrics = this.telemetry.snapshot(hardwareId, requested);
      const row = { id: device.id, area: record.area, hardwareId, host: device.host, requestedTransport: requested,
        transport: diagnostic ? null : requested, diagnostic, metrics };
      if (!adapter) return row;
      const values = {};
      for (const [component, state] of Object.entries(adapter.state)) {
        if (!/^(switch|light|cover|bthomesensor):\d+$/.test(component)) continue;
        for (const key of ['output', 'brightness', 'current_pos', 'slat_pos', 'apower', 'voltage', 'current', 'value']) {
          if (typeof state?.[key] === 'boolean' || typeof state?.[key] === 'number') values[component + '.' + key] = state[key];
        }
      }
      return { ...row, connected: adapter.connected, updatedAt: adapter.lastStatusAt,
        lastContactAt: adapter.lastContactAt, values, capabilities: adapter.capabilities(),
        interruptions: Math.max(0, (adapter.interruptions ?? 0) -
          (this.interruptionBaselines.get(JSON.stringify([hardwareId, requested])) ?? 0)), diagnostic: adapter.lastDiagnostic ?? null };
    });
    return { writtenAt: Date.now(), devices, history: this.previousHistory, controller: this.controllerStatus(),
      runtime: { node: process.versions.node, architecture: process.arch, platform: process.platform,
        memoryMiB: Math.round(process.memoryUsage().rss / 1048576) } };
  }

  save() {
    if (!this.storage) return Promise.resolve();
    this.saveTail = this.saveTail.catch(() => {}).then(() => atomicJSON(path.join(this.storage, CONNECTIONS), this.captureState()))
      .catch(() => this.log.warn?.('ZEPRA connection monitor could not be saved.'));
    return this.saveTail;
  }

  resetMonitor() {
    const reset = this.resetTail.catch(() => {}).then(() => {
      const operation = this.saveTail.catch(() => {}).then(async () => {
        if (!this.storage) throw safeError('monitor_reset_save_failed');
        const state = this.captureState(), resetId = randomUUID();
        const history = previousSession(state);
        const empty = { requests: 0, timeouts: 0, errors: 0, averageMs: null,
          sinceAt: null, updatedAt: null, lastError: null, byKind: {} };
        const resetState = { ...state, resetId, history,
          devices: state.devices.map(row => ({ ...row, metrics: { ...empty },
            ...(row.interruptions === undefined ? {} : { interruptions: 0 }) })) };
        try {
          const file = path.join(this.storage, CONNECTIONS);
          await atomicJSON(file, resetState);
          const verified = JSON.parse(await fs.promises.readFile(file, 'utf8'));
          if (verified.resetId !== resetId || JSON.stringify(verified) !== JSON.stringify(resetState)) {
            throw safeError('monitor_reset_save_failed');
          }
        } catch { throw safeError('monitor_reset_save_failed'); }
        // Only a verified durable reset rotates the last session and counters.
        // Request wrappers/connections remain in place; old inflight completions
        // still reach the archive but cannot refill this new telemetry epoch.
        this.previousHistory = history;
        this.telemetry.reset();
        for (const [hardwareId, entry] of this.hubs) {
          const transport = entry.adapter.kind ?? this.devices.find(row => row.hardwareId === hardwareId)?.requested;
          this.interruptionBaselines.set(JSON.stringify([hardwareId, transport]), entry.adapter.interruptions ?? 0);
        }
        return { reset: true, resetAt: resetState.writtenAt };
      });
      this.saveTail = operation.catch(() => {});
      return operation;
    });
    this.resetTail = reset.catch(() => {});
    return reset;
  }

  async close() {
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.pendingSave);
    // Let an explicit pairing finish its one attempt before closing controller storage.
    await this.server?.close();
    await this.pairing;
    await Promise.allSettled(this.inspections.values());
    await Promise.allSettled([...this.hubs.values()].map(entry => entry.adapter.disconnect()));
    await this.matter?.close();
    if (this.active) await this.save();
    await this.evidenceTail.catch(() => {});
    await this.resetTail.catch(() => {});
    this.unsubscribeSamples?.();
    await this.history.close();
  }
}

module.exports = { Connections, EVIDENCE, CONNECTIONS, MATTER_MAP, matterEligible, matterReadiness, readObject, requestedTransport };
