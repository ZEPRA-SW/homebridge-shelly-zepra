'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readTimeoutMs,rpcTimeoutMs,httpTimeoutMs}=require('../lib/local-read-timeout');
const {Client}=require('../engines/universal/lib/client');
const {ShellyClient}=require('../engines/shading/lib/client');
const {WebSocketTransport}=require('../lib/transports/websocket');
const {Connections}=require('../lib/transports/connections');
const {CombinedPlatform}=require('../index');
const {Telemetry}=require('../lib/transports/telemetry');
const cfg={id:'test-device',name:'Test device',host:'192.0.2.10',shellyDeviceId:'aabbccddeeff',betaMode:'manual'};
const flush=async()=>{for(let i=0;i<24;i++)await Promise.resolve();};

function fakeDeadlines(t){
 t.mock.timers.enable({apis:['setTimeout']});
 const values=[];
 t.mock.method(AbortSignal,'timeout',ms=>{values.push(ms);const c=new AbortController();setTimeout(()=>c.abort(new DOMException('deadline','TimeoutError')),ms);return c.signal;});
 return values;
}
function socketClass(){
 return class Socket extends EventTarget{
  static frames=[];
  constructor(){super();queueMicrotask(()=>this.dispatchEvent(new Event('open')));}
  send(raw){const frame=JSON.parse(raw);this.constructor.frames.push(frame);if(['Shelly.GetDeviceInfo','Shelly.GetStatus'].includes(frame.method))queueMicrotask(()=>this.reply(frame.id,frame.method==='Shelly.GetDeviceInfo'?{mac:cfg.shellyDeviceId,gen:2,profile:'switch'}:{'switch:0':{output:false}}));}
  reply(id,result={}){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({id,src:'shelly-'+cfg.shellyDeviceId,result})}));}
  close(){this.dispatchEvent(new Event('close'));}
 };
}

test('local read deadline defaults to 15 seconds and rejects invalid configuration before use',()=>{
 assert.equal(readTimeoutMs({}),15000);
 for(const value of [8,15,37,60])assert.equal(readTimeoutMs({localReadTimeoutSeconds:value}),value*1000);
 for(const value of [null,0,7,61,8.5,'15',true,NaN,Infinity,-Infinity]){
  const config={...cfg,localReadTimeoutSeconds:value};
  for(const build of [()=>readTimeoutMs(config),()=>new Client(config),()=>new ShellyClient(config),()=>new WebSocketTransport(config),()=>new Connections(undefined,{localReadTimeoutSeconds:value})])assert.throws(build,/ganze Zahl zwischen 8 und 60/);
 }
});

test('only explicit query-free HTTP/RPC read routes receive the longer budget',()=>{
 const config={localReadTimeoutSeconds:37};
 for(const path of ['/shelly','/status','/settings','/rpc/Matter.GetConfig','/rpc/Matter.GetStatus'])assert.equal(httpTimeoutMs(config,path),37000,path);
 for(const method of ['Shelly.GetDeviceInfo','Shelly.GetStatus','Shelly.GetConfig','Shelly.GetComponents','Sys.GetStatus','Cover.GetStatus','Cover.GetConfig','BTHomeDevice.GetKnownObjects','BTHomeSensor.GetStatus']){
  assert.equal(rpcTimeoutMs(config,method),37000,method);
  assert.equal(httpTimeoutMs(config,'/rpc',{method}),37000,method);
 }
 for(const path of ['/reboot','/relay/0?turn=on','/light/0?brightness=20','/settings?mode=roller','/status?turn=on','/rpc/Shelly.Reboot','/rpc/Switch.Toggle','/other','/rpc/Shelly.GetStatus?unexpected=1'])assert.equal(httpTimeoutMs(config,path),8000,path);
 for(const method of ['Switch.Set','Cover.GoToPosition','Cover.Open','Cover.Close','Cover.Stop','Shelly.Reboot','Thermostat.SetConfig','Unknown.GetStatus'])assert.equal(rpcTimeoutMs(config,method),8000,method);
 assert.equal(httpTimeoutMs(config,'/other',{method:'Shelly.GetStatus'}),8000);
});

for(const kind of ['general','cover'])test(kind+' HTTP reads can complete after eight seconds within the chosen deadline',async t=>{
 const values=fakeDeadlines(t);let sent=0;
 const fetcher=(_url,options)=>new Promise((resolve,reject)=>{
  sent++;options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
  setTimeout(()=>resolve(Response.json(options.body?{id:JSON.parse(options.body).id,result:{ok:true}}:{ok:true})),10000);
 });
 const client=kind==='general'?new Client({...cfg,localReadTimeoutSeconds:15},fetcher):new ShellyClient({...cfg,localReadTimeoutSeconds:15},fetcher);
 const job=kind==='general'?client.http('/status'):client.request('Cover.GetStatus',{id:0});let settled=false;job.then(()=>settled=true,()=>settled=true);
 t.mock.timers.tick(8001);await flush();assert.equal(settled,false);assert.equal(sent,1);
 t.mock.timers.tick(1999);assert.deepEqual(await job,{ok:true});assert.deepEqual(values,[15000]);
});

for(const kind of ['general','cover'])test(kind+' HTTP timeout diagnostics report configured read budget and body phase',async t=>{
 const values=fakeDeadlines(t);
 const fetcher=async(_url,options)=>({ok:true,status:200,json:()=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}))});
 const client=kind==='general'?new Client({...cfg,localReadTimeoutSeconds:22},fetcher):new ShellyClient({...cfg,localReadTimeoutSeconds:22},fetcher);
 const job=kind==='general'?client.http('/status'):client.request('Cover.GetStatus',{id:0});
 const rejection=assert.rejects(job,error=>{assert.equal(error.rpcDiagnostic.timeoutMs,22000);assert.equal(error.rpcDiagnostic.phase,'response-body');assert.equal(error.rpcDiagnostic.category,'timeout');assert.equal(error.rpcDiagnostic.timeoutSource,'request-deadline');return true;});
 await flush();t.mock.timers.tick(22000);await rejection;assert.deepEqual(values,[22000]);
});

for(const kind of ['general','cover','gen1'])test(kind+' actual HTTP mutation keeps eight seconds and is not replayed',async t=>{
 const values=fakeDeadlines(t);let sent=0;
 const fetcher=(_url,options)=>new Promise((_,reject)=>{sent++;options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});});
 const client=kind==='cover'?new ShellyClient({...cfg,localReadTimeoutSeconds:60},fetcher):new Client({...cfg,localReadTimeoutSeconds:60},fetcher);
 const job=kind==='cover'?client.request('Cover.GoToPosition',{id:0,pos:50}):kind==='gen1'?client.http('/relay/0?turn=on'):client.rpc('Switch.Set',{id:0,on:true});
 const rejection=assert.rejects(job,error=>{assert.equal(error.rpcDiagnostic.timeoutMs,8000);assert.equal(error.rpcDiagnostic.category,'timeout');return true;});
 t.mock.timers.tick(8000);await rejection;assert.equal(sent,1);assert.deepEqual(values,[8000]);
});

test('root read timeout reaches both HTTP engines, WebSocket adapter, probe and Matter maintenance without changing cloud config',async()=>{
 const device={...cfg,localReadTimeoutSeconds:8};
 const connections=new Connections(undefined,{localReadTimeoutSeconds:37,devices:[device],shading:{devices:[]}});
 const general=connections.makeClient('devices',device,config=>new Client(config));assert.equal(readTimeoutMs(general.config),37000);assert.equal(device.localReadTimeoutSeconds,8);
 const cover={...device,id:'cover'};
 const shades=new Connections(undefined,{localReadTimeoutSeconds:37,shading:{devices:[cover]}});
 const shade=shades.makeClient('shading',cover,config=>new ShellyClient(config));assert.equal(readTimeoutMs(shade.localReadTimeoutConfig),37000);
 const ws={...device,transport:'websocket'};let adapterConfig;
 const sockets=new Connections(undefined,{localReadTimeoutSeconds:37,devices:[ws]}, {websocketFactory:config=>{adapterConfig=config;return new WebSocketTransport(config,{Socket:socketClass()});}});
 sockets.makeClient('devices',ws,assert.fail);assert.equal(adapterConfig.localReadTimeoutSeconds,37);assert.equal(sockets.hubs.get(cfg.shellyDeviceId).adapter.readTimeoutMs,37000);assert.equal(sockets.hubs.get(cfg.shellyDeviceId).adapter.timeout,8000);
 let probed;
 const probe=new Connections(undefined,{localReadTimeoutSeconds:37,devices:[device]}, {probeFactory:config=>{probed=config;return{identify:async()=>{throw Error('stop before IO');}};}});
 await assert.rejects(probe.probe(probe.find('devices',device.id)));assert.equal(probed.localReadTimeoutSeconds,37);
 connections.find=()=>({requested:'matter'});let maintained;connections.makeMaintenanceClient('devices',{...device,rebootEnabled:true},{},config=>{maintained=config;return {};});assert.equal(maintained.localReadTimeoutSeconds,37);
 const cloud={...device,id:'cloud',connection:'cloud'};const clouds=new Connections(undefined,{localReadTimeoutSeconds:37,devices:[cloud]});let passed;clouds.makeClient('devices',cloud,config=>{passed=config;return {};});assert.equal(passed,cloud);
});

test('invalid root local read timeout leaves CombinedPlatform inactive before any client/store callbacks',()=>{
 const messages=[];const platform=new CombinedPlatform({error:message=>messages.push(message)},{localReadTimeoutSeconds:3,devices:[],shading:{devices:[]}},{});
 assert.equal(platform.configurationError,true);assert.equal(platform.connections,undefined);assert.equal(messages.length,1);
});

test('WebSocket read can arrive late without changing the eight-second socket deadline',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const Socket=socketClass();
 const transport=new WebSocketTransport({...cfg,localReadTimeoutSeconds:15},{Socket});t.after(()=>transport.disconnect());
 await transport.connect();const job=transport.rpc('Shelly.GetConfig');let settled=false;job.then(()=>settled=true,()=>settled=true);
 t.mock.timers.tick(10000);await flush();assert.equal(settled,false);
 const frame=Socket.frames.at(-1);transport.socket.reply(frame.id,{ok:true});assert.deepEqual(await job,{ok:true});assert.equal(transport.timeout,8000);
});

test('WebSocket read timeout has read-only diagnostics without an unknown command acknowledgement',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const Socket=socketClass();const transport=new WebSocketTransport({...cfg,localReadTimeoutSeconds:22},{Socket});t.after(()=>transport.disconnect());await transport.connect();
 const telemetry=new Telemetry();const job=telemetry.measure(cfg.shellyDeviceId,'websocket','read',()=>transport.rpc('Shelly.GetConfig'));const rejection=assert.rejects(job,error=>{assert.equal(error.code,'WS_RPC_TIMEOUT');assert.equal(error.message,'RPC read timeout');assert.equal(error.rpcDiagnostic.timeoutMs,22000);assert.equal(error.rpcDiagnostic.method,'Shelly.GetConfig');assert.equal(error.rpcDiagnostic.acknowledgement,undefined);return true;});
 t.mock.timers.tick(22000);await rejection;assert.equal(Socket.frames.filter(f=>f.method==='Shelly.GetConfig').length,1);assert.equal(telemetry.snapshot(cfg.shellyDeviceId,'websocket').timeouts,1);
});

test('WebSocket command timeout retains unknown acknowledgement and is never replayed after reconnect',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const Socket=socketClass();const transport=new WebSocketTransport({...cfg,localReadTimeoutSeconds:60},{Socket});t.after(()=>transport.disconnect());await transport.connect();
 const job=transport.executeManual('Switch.Set',{id:0,on:true});const rejection=assert.rejects(job,error=>{assert.equal(error.message,'RPC timeout; acknowledgment unknown');assert.equal(error.rpcDiagnostic.timeoutMs,8000);assert.equal(error.rpcDiagnostic.method,'Switch.Set');assert.equal(error.rpcDiagnostic.acknowledgement,'unknown');return true;});
 await flush();assert.equal(Socket.frames.filter(f=>f.method==='Switch.Set').length,1);t.mock.timers.tick(8000);await rejection;
 t.mock.timers.tick(1250);await flush();assert.equal(transport.connected,true);assert.equal(Socket.frames.filter(f=>f.method==='Switch.Set').length,1);
});

test('WebSocket connection loss during a read does not claim an uncertain write result',async t=>{
 const Socket=socketClass();const transport=new WebSocketTransport(cfg,{Socket});t.after(()=>transport.disconnect());await transport.connect();
 const telemetry=new Telemetry();const job=telemetry.measure(cfg.shellyDeviceId,'websocket','read',()=>transport.rpc('Shelly.GetConfig'));const rejection=assert.rejects(job,error=>{assert.equal(error.message,'Connection lost during RPC read');assert.equal(error.rpcDiagnostic.category,'network');assert.equal(error.rpcDiagnostic.acknowledgement,undefined);return true;});transport.lose(transport.socket);await rejection;assert.equal(telemetry.snapshot(cfg.shellyDeviceId,'websocket').errors,1);
});

test('WebSocket connection opening still times out after eight seconds with a sixty-second read setting',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const transport=new WebSocketTransport({...cfg,localReadTimeoutSeconds:60},{Socket:socketClass()});
 const job=transport.openSocket(new EventTarget());const rejection=assert.rejects(job,error=>{assert.equal(error.code,'WS_CONNECT_TIMEOUT');assert.equal(error.rpcDiagnostic.timeoutMs,8000);assert.equal(error.rpcDiagnostic.phase,'connect');return true;});t.mock.timers.tick(8000);await rejection;
});
