'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { WebSocketTransport } = require('../lib/transports/websocket');
const { WebSocketHub, WebSocketDeviceClient, WebSocketCoverClient } = require('../lib/transports/websocket-clients');
const { MatterCoverClient, MatterHub } = require('../lib/transports/matter-clients');
const { MatterTransport } = require('../lib/transports/matter');
const { CoverController } = require('../engines/shading/lib/controller');

const config = {
  id: 'device',
  host: '192.0.2.10',
  shellyDeviceId: 'aabbccddeeff',
  betaMode: 'manual',
};

function shellySocket() {
  return class Socket extends EventTarget {
    static frames = [];
    constructor() {
      super();
      this.dynamicAccess = 'rw';
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    emitMessage(frame) {
      this.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({src:'shelly-aabbccddeeff', ...frame}),
      }));
    }
    send(raw) {
      const frame = JSON.parse(raw);
      this.constructor.frames.push(frame);
      queueMicrotask(() => {
        let result = {};
        if (frame.method === 'Shelly.GetDeviceInfo') {
          result = {mac:'AABBCCDDEEFF',gen:2,profile:'switch'};
          this.onIdentity?.();
        } else if (frame.method === 'Shelly.GetStatus') {
          result = this.status ?? {'light:0':{output:false,brightness:20}};
        } else if (frame.method === 'Shelly.GetComponents') {
          result = {total:1,components:[{key:'boolean:200',attrs:{access:this.dynamicAccess},status:{value:false}}]};
        }
        this.emitMessage({id:frame.id,result});
      });
    }
    close() { this.dispatchEvent(new Event('close')); }
  };
}

test('WebSocket uses push updates for state and rechecks virtual access and reboot permission before writing', async t => {
  const Socket = shellySocket();
  const device = {...config,rebootEnabled:true,virtualComponents:[{component:'boolean:200',name:'Test',mode:'switch'}]};
  const transport = new WebSocketTransport(device,{Socket});
  t.after(() => transport.disconnect());
  const client = new WebSocketDeviceClient(device,new WebSocketHub(transport));
  assert.equal((await client.snapshot()).status['light:0'].brightness,20);
  transport.socket.emitMessage({method:'NotifyStatus',params:{'light:0':{brightness:35}}});
  assert.equal((await client.snapshot()).status['light:0'].brightness,35);
  await client.write('light:0',{brightness:50});
  assert.equal(Socket.frames.filter(frame => frame.method === 'Shelly.GetStatus').length,1);
  assert.deepEqual(Socket.frames.find(frame => frame.method === 'Light.Set').params,{id:0,brightness:50});
  await client.write('boolean:200',{value:true});
  transport.socket.dynamicAccess = 'r';
  await assert.rejects(client.write('boolean:200',{value:false}),/nur lesbar/);
  assert.equal(Socket.frames.filter(frame => frame.method === 'Boolean.Set').length,1);
  let due = true;
  transport.socket.onIdentity = () => { due = false; };
  await assert.rejects(client.reboot(() => due),/COMMAND_CANCELLED/);
  assert.equal(Socket.frames.some(frame => frame.method === 'Shelly.Reboot'),false);
  transport.socket.onIdentity = undefined;
  await client.reboot(() => true);
  assert.equal(Socket.frames.filter(frame => frame.method === 'Shelly.Reboot').length,1);
});

test('Matter uses the same discovered nested covering endpoint for height and a deferred tilt correction', async t => {
  const device = {...config,area:'shading',deviceType:'raffstore',matterEndpoint:2};
  const calls = [], state = {lift:8000,tilt:7000,motion:0};
  const cluster = {
    getCurrentPositionLiftPercent100thsAttributeFromCache:()=>state.lift,
    getCurrentPositionTiltPercent100thsAttributeFromCache:()=>state.tilt,
    getOperationalStatusAttributeFromCache:()=>({lift:state.motion}),
    goToLiftPercentage:async params=>calls.push(params),
    goToTiltPercentage:async params=>calls.push(params),
  };
  const covering = {number:2,getClusterClient:()=>cluster};
  const event = {on(){},off(){}};
  const node = {
    isConnected:true,initialized:true,connect(){},async disconnect(){},
    events:{attributeChanged:event,stateChanged:event},
    getDevices:()=>[{number:1,getClusterClient:()=>undefined,getChildEndpoints:()=>[covering]}],
  };
  const transport = new MatterTransport(device,{binding:{clusters:{WindowCoveringCluster:{id:258}}},nodeFor:async()=>node});
  const hub = new MatterHub(transport,{info:{mac:'AABBCCDDEEFF'}});
  const control = new CoverController(new MatterCoverClient(device,hub),0,()=>{},0,{preserveSlatPosition:true});
  t.after(async()=>{control.dispose();await transport.disconnect();});
  await control.set('pos',60);
  assert.deepEqual(calls,[{liftPercent100thsValue:4000}]);
  Object.assign(state,{lift:4000,tilt:0,motion:1});
  await control.refresh();
  assert.equal(calls.length,1);
  state.motion=0;
  await control.refresh();
  assert.deepEqual(calls,[{liftPercent100thsValue:4000},{tiltPercent100thsValue:7000}]);
});

test('WebSocket cover maintenance reads fresh status and defers when protection changes during identity check', async t => {
  const Socket = shellySocket();
  const device = { ...config, dailyReboot: {enabled:true,time:'03:00'} };
  const transport = new WebSocketTransport(device,{Socket});
  t.after(() => transport.disconnect());
  const client = new WebSocketCoverClient(device,new WebSocketHub(transport));
  await transport.connect();
  transport.socket.status = {'cover:0': {state:'opening'}};
  assert.deepEqual(await client.readMaintenanceStatus(),transport.socket.status);
  assert.equal(Socket.frames.filter(frame=>frame.method==='Shelly.GetStatus').length,2);
  let allowed=true;
  transport.socket.onIdentity=()=>{allowed=false;};
  await assert.rejects(client.call('Shelly.Reboot',{},()=>allowed),{code:'REBOOT_DEFERRED'});
  assert.equal(Socket.frames.filter(frame=>frame.method==='Shelly.Reboot').length,0);
  transport.socket.onIdentity=undefined;
  await client.call('Shelly.Reboot',{},()=>true);
  assert.equal(Socket.frames.filter(frame=>frame.method==='Shelly.Reboot').length,1);
});
