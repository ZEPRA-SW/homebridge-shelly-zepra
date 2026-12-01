'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Connections, EVIDENCE, MATTER_MAP } = require('../lib/transports/connections');
const { atomicJSON } = require('../lib/transports/storage');
const { CombinedPlatform } = require('../index');

const cover = {
  id: 'cover', name: 'Cover', host: '192.0.2.20', shellyDeviceId: '112233445566', deviceType: 'raffstore',
};
const child = { username: '02:00:00:00:00:01' };
const config = device => ({ _bridge: child, shading: { devices: [device] } });
const info = { mac: '112233445566', id: 'shelly2pmg3-112233445566', gen: 3, profile: 'cover', ver: '1.7.0' };

test('pairing checks a saved HTTP Raffstore without a test role and requires explicit transport selection', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'zepra-v2-pair-'));
  t.after(() => fs.rm(storage, { recursive: true, force: true }));
  const cluster = {
    getCurrentPositionLiftPercent100thsAttributeFromCache: () => 6000,
    getCurrentPositionTiltPercent100thsAttributeFromCache: () => 5500,
    getOperationalStatusAttributeFromCache: () => ({ lift: 0 }),
  };
  const event = { on() {}, off() {} };
  const node = {
    initialized: true, isConnected: true, connect() {}, async disconnect() {},
    events: { attributeChanged: event, stateChanged: event },
    getDevices: () => [{ number: 1, getClusterClient: item => item.id === 258 ? cluster : undefined }],
  };
  const mapping = { hardwareId: cover.shellyDeviceId, nodeId: '123', host: cover.host, confirmedByUser: true };
  const controller = {
    binding: { clusters: { WindowCoveringCluster: { id: 258 }, OnOffCluster: { id: 6 } } },
    status: () => ({ started: true, nodeCount: 1 }),
    async nodeFor() { return node; },
    async commission(device, _code, confirmed) {
      assert.equal(device.id, cover.id);
      assert.equal(confirmed, true);
      await fs.mkdir(path.dirname(path.join(storage, MATTER_MAP)), { recursive: true });
      await atomicJSON(path.join(storage, MATTER_MAP), { [cover.shellyDeviceId]: mapping });
      return mapping;
    },
    async close() {},
  };
  const scheduledCover = { ...cover, dailyReboot: { enabled: true, time: '03:00' } };
  const connections = new Connections(storage, config(scheduledCover), {
    matterFactory: () => controller,
    probeFactory: () => ({ identify: async () => info, http: async url =>
      url.endsWith('GetStatus') ? { commissionable: true, num_fabrics: 0 } : { enable: true } }),
  });
  const job = await connections.handle('commission-start', { id: cover.id, area: 'shading', code: '11223344556', confirmed: true });
  await connections.pairing;
  assert.equal((await connections.handle('job-status', job)).state, 'complete');
  assert.equal(connections.find('shading', cover.id).requested, 'http');
  const proof = JSON.parse(await fs.readFile(path.join(storage, EVIDENCE), 'utf8'))[cover.shellyDeviceId];
  assert.equal(proof.matterPaired, true);
  assert.equal(proof.matterTiltVerified, true);
  const matterCover = { ...scheduledCover, transport: 'matter' };
  const changed = new Connections(storage, config(matterCover), { matterFactory: () => controller });
  assert.equal(changed.find('shading', cover.id).diagnostic, null);
  assert.equal(changed.runtimeDevice('shading', cover).id, cover.id);
  const maintenance = { call() {} };
  assert.equal(changed.makeMaintenanceClient('shading', matterCover, {}, () => maintenance), maintenance);
  await Promise.all([connections.close(), changed.close()]);
});

test('a scheduled restart uses the active client on HTTP and WebSocket devices', () => {
  const dimmer = { ...cover, id: 'dimmer', transport: 'websocket', generation: 'rpc', rebootEnabled: true, rebootTime: '04:00' };
  for (const transport of ['http','websocket']) {
    const device = {...dimmer,transport};
    const connections = new Connections(undefined, { devices: [device] });
    const active = { reboot() {} };
    assert.equal(connections.makeMaintenanceClient('devices', device, active, assert.fail), active);
    assert.equal(connections.makeMaintenanceClient('devices', { ...device, rebootEnabled: false }, active, assert.fail), undefined);
  }
});

test('an invalid explicit Matter selection blocks network commands instead of falling back to HTTP', async () => {
  const connection = new Connections(undefined, config({ ...cover, transport: 'matter' }));
  let legacyCalls = 0;
  const client = connection.makeClient('shading', cover, () => ({
    readCover() { legacyCalls++; }, call() { legacyCalls++; }
  }));
  await assert.rejects(client.readCover(0), /own_child_bridge_required/);
  await assert.rejects(client.call('Cover.Open', { id: 0 }), /own_child_bridge_required/);
  assert.equal(legacyCalls, 0);
});

test('ordinary devices retain their HTTP or cloud client and record HTTP timeout samples', async () => {
  const cloud = { id: 'cloud', name: 'Cloud', connection: 'cloud', cloudDeviceId: 'cloud-1' };
  const active = new Connections(undefined, { ...config(cover), devices: [cloud] });
  const keepCloud = { marker: 'cloud', http() { assert.fail('unexpected call'); } };
  assert.equal(active.makeClient('devices', cloud, () => keepCloud), keepCloud);
  const original = Error('request deadline', { cause: Object.assign(Error(), { code: 'ETIMEDOUT' }) });
  const client = active.makeClient('shading', cover, () => ({ request() { throw original; } }));
  await assert.rejects(client.request('Cover.GetStatus'), error => error === original);
  const metric = active.telemetry.snapshot(cover.shellyDeviceId, 'http');
  assert.equal(metric.requests, 1);
  assert.equal(metric.timeouts, 1);
});

test('a saved transport switch retains the legacy Apple Home accessory and its services', async t => {
  const modulePath = process.env.SHELLY_HOMEBRIDGE_VERSION === '2'
    ? path.join(path.dirname(require.resolve('homebridge-v2')), 'api.js') : 'homebridge/lib/api';
  const { HomebridgeAPI } = require(modulePath);
  const api = new HomebridgeAPI();
  const updated = [];
  api.updatePlatformAccessories = devices => updated.push(...devices);
  api.registerPlatformAccessories = () => assert.fail('legacy cover should keep its existing accessory');
  api.unregisterPlatformAccessories = () => assert.fail('legacy cover should keep its existing accessory');
  const oldStoragePath = api.user.storagePath;
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'zepra-v2-uuid-'));
  api.user.storagePath = () => storage;
  t.after(async () => {
    api.user.storagePath = oldStoragePath;
    await fs.rm(storage, { recursive: true, force: true });
  });
  const p = new CombinedPlatform({ info() {}, warn() {}, error: assert.fail }, config({ ...cover, transport: 'websocket' }), api);
  const tile = new api.platformAccessory('Cover', api.hap.uuid.generate('homebridge-shelly-raffstore:' + cover.id));
  tile.context = { deviceId: cover.id, combinedEngine: 'shading' };
  p.configureAccessory(tile);
  p.shading.makeClient = () => ({
    async readCover() { return { config: { slat: { enable: true } }, status: {
      pos_control: true, current_pos: 50, slat_pos: 30, state: 'stopped',
    } }; },
  });
  try {
    p.shading.launch();
    await p.shading.devices[0].initialPoll;
    assert.ok(updated.includes(tile));
    assert.ok(tile.getService(api.hap.Service.WindowCovering));
  } finally {
    api.emit('shutdown');
    await p.shading.statusStore.close();
    await p.devices.statusStore?.tail;
  }
});
