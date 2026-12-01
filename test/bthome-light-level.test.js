'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {model,command}=require('../engines/universal/lib/model');
const {sanitizeBthome,StatusStore}=require('../engines/universal/lib/status');
const {bthomeStatus}=require('../engines/universal/lib/bthome-status');
const {Platform}=require('../engines/universal');

// Metadata layout observed on a Pro 4PM with BLU Motion ZB; addresses are test-only.
function fixture(){
 const now=2000000,address='aa:bb:11:22:33:44';
 const sensor={id:'Motion_ZB',name:'BLU Motion ZB',deviceComponent:'bthomedevice:200',sensorType:'bthome'};
 const host={id:'host',name:'Host',host:'192.0.2.37',shellyDeviceId:'aabbccddeeff',generation:'rpc',channels:[],inputs:[],bthome:[sensor]};
 const value=(key,obj_id,raw)=>({key,config:{addr:address,obj_id,idx:0},status:{value:raw,last_updated_ts:now}});
 const snap={gen:2,info:{mac:host.shellyDeviceId,app:'Pro4PM',ver:'2.1.1',profile:'switch'},status:{'switch:0':{output:false}},settings:{},components:[
  {key:sensor.deviceComponent,config:{addr:address},attrs:{model_id:19},status:{paired:false,last_updated_ts:now}},
  value('bthomesensor:200',1,100),value('bthomesensor:201',33,false),value('bthomesensor:202',100,1),
 ]};
 return {now,sensor,host,snap,raw:snap.components[3]};
}
const group=f=>model(f.snap,f.host,f.now).bluetooth[0];
const level=f=>group(f).descriptors.find(d=>d.key==='bthomesensor:202');

test('BLU Motion ZB object 0x64 maps to an ordinal level without fabricated lux or output controls',()=>{
 const f=fixture(),g=group(f),d=level(f);
 assert.equal(g.fault,false);assert.equal(g.descriptors.length,3);
 assert.deepEqual(d,{key:'bthomesensor:202',type:'lightLevel',name:'bthomesensor:202',metric:'LightLevel',unit:'',values:{LightLevel:1},fault:false,observedAt:f.now*1000});
 assert.deepEqual(g.descriptors.find(d=>d.type==='battery').values,{BatteryLevel:100,StatusLowBattery:0,ChargingState:2});
 assert.deepEqual(g.descriptors.find(d=>d.type==='motion').values,{MotionDetected:false});
 assert.ok(!g.descriptors.some(d=>d.type==='lux'||Object.hasOwn(d.values,'CurrentAmbientLightLevel')));
 assert.equal(d.output,undefined);assert.equal(d.control,undefined);assert.throws(()=>command(d,'LightLevel',2),/nicht unterstützt/);
});

test('all three light states, including zero, remain exact and unitless',()=>{
 const f=fixture();
 for(const raw of [0,1,2]){f.raw.status.value=raw;const d=level(f);assert.equal(d.fault,false);assert.deepEqual(d.values,{LightLevel:raw});assert.equal(d.unit,'');}
});

test('invalid light-state values retain the component and metric, fault instead of coercing or clamping',()=>{
 const f=fixture();
 for(const raw of [undefined,null,false,true,'0','1',-1,3,1.5,NaN,Infinity,-Infinity,{},[]]){
  f.raw.status.value=raw;const d=level(f);
  assert.ok(d,String(raw));assert.equal(d.key,'bthomesensor:202');assert.equal(d.type,'lightLevel');assert.equal(d.metric,'LightLevel');assert.equal(d.unit,'');
  assert.equal(d.fault,true,String(raw));assert.deepEqual(d.values,{});assert.deepEqual(d.missingValues,['LightLevel']);
 }
});

test('generic BTHome keeps its 24-hour default and honors an explicit stale limit',()=>{
 const f=fixture();f.now+=86400;assert.equal(level(f).fault,false);f.now+=.001;assert.equal(level(f).fault,true);assert.deepEqual(level(f).values,{});
 f.now=2000000;f.sensor.staleAfter=60;f.raw.status.last_updated_ts=f.now-60;assert.equal(level(f).fault,false);f.now+=.001;assert.equal(level(f).fault,true);
});

test('missing, future and invalid sensor timestamps never become a valid light state',()=>{
 const f=fixture();
 for(const ts of [undefined,null,0,-1,'2000000',NaN,Infinity,f.now+5.001]){
  f.raw.status.last_updated_ts=ts;const d=level(f);assert.equal(d.fault,true,String(ts));assert.deepEqual(d.values,{});assert.equal(d.metric,'LightLevel');
 }
 f.raw.status={value:0,last_update_ts:f.now};assert.equal(level(f).fault,false);assert.deepEqual(level(f).values,{LightLevel:0});
 f.raw.status.last_update_ts=f.now+5;assert.equal(level(f).fault,false,'existing five-second clock tolerance is unchanged');
});

test('light-level component faults and device faults are carried through status without losing mapping',()=>{
 for(const patch of [{is_valid:false},{errors:['sensor_error']}]){
  const f=fixture();Object.assign(f.raw.status,patch);const d=level(f);assert.equal(d.fault,true);assert.deepEqual(d.values,{});
 }
 const f=fixture();f.snap.components[0].status.errors=['device_error'];const stored=sanitizeBthome(bthomeStatus(f.snap,model(f.snap,f.host,f.now)),true)[0];
 assert.equal(stored.fault,true);const d=stored.readings.find(r=>r.type==='lightLevel');assert.equal(d.metric,'LightLevel');assert.equal(d.fault,true);assert.deepEqual(d.values,{});
});

test('light-level mappings match the selected Bluetooth device address, independently of component IDs',()=>{
 const f=fixture();f.snap.components[0].config.addr='AABB11223344';f.raw.config.addr='AA-BB-11-22-33-44';
 f.snap.components.push({key:'bthomesensor:250',config:{addr:'11:22:33:44:55:66',obj_id:100},status:{value:2,last_updated_ts:f.now}});
 assert.equal(level(f).values.LightLevel,1);assert.ok(!group(f).descriptors.some(d=>d.key==='bthomesensor:250'));
});

test('existing object 0x05 still exposes real lux separately from ordinal light levels',()=>{
 const f=fixture();f.snap.components.push({key:'bthomesensor:203',config:{addr:f.raw.config.addr,obj_id:5},status:{value:0,last_update_ts:f.now}});
 const g=group(f);assert.deepEqual(g.descriptors.find(d=>d.type==='lux').values,{CurrentAmbientLightLevel:.0001});assert.deepEqual(level(f).values,{LightLevel:1});
 f.snap.components[4].status.value=42;assert.equal(group(f).descriptors.find(d=>d.type==='lux').values.CurrentAmbientLightLevel,42);
});

test('host-reported original BLU Motion model 5 omits only its unsupported ordinal component and retains actual lux, battery and motion',()=>{
 const f=fixture();f.snap.components[0].attrs.model_id=5;
 f.snap.components.push({key:'bthomesensor:204',config:{addr:f.raw.config.addr,obj_id:5},status:{value:227,last_updated_ts:f.now}});
 for(const raw of [null,0,1,2]){
  f.raw.status={value:raw,last_updated_ts:raw===null?0:f.now};
  const m=model(f.snap,f.host,f.now),g=m.bluetooth[0];
  assert.deepEqual(g.unsupportedKeys,['bthomesensor:202']);assert.equal(g.descriptors.some(d=>d.key==='bthomesensor:202'),false);
  assert.deepEqual(g.descriptors.find(d=>d.type==='lux').values,{CurrentAmbientLightLevel:227});
  assert.deepEqual(g.descriptors.find(d=>d.type==='battery').values,{BatteryLevel:100,StatusLowBattery:0,ChargingState:2});
  assert.deepEqual(g.descriptors.find(d=>d.type==='motion').values,{MotionDetected:false});
  const status=sanitizeBthome(bthomeStatus(f.snap,m),true)[0];
  assert.equal(status.readings.length,3);assert.equal(status.readings.some(r=>r.component==='bthomesensor:202'),false);
 }
});

test('known ZB model 19 and unknown host models retain ordinal identity and fault rules regardless of configured motion label',()=>{
 for(const attrs of [{model_id:19},{model_id:999},{model_id:'5'},undefined]){
  const f=fixture();f.sensor.sensorType='blu-motion';f.snap.components[0].attrs=attrs;
  // Metadata in configuration is not host-reported capability metadata.
  f.snap.components[0].config.attrs={model_id:5};f.snap.components[0].config.meta={ui:{attrs:{model_id:5}}};
  f.raw.status={value:null,last_updated_ts:0};
  let g=group(f),status=bthomeStatus(f.snap,model(f.snap,f.host,f.now))[0];
  assert.equal(g.unsupportedKeys,undefined);assert.equal(level(f).fault,true);assert.deepEqual(level(f).values,{});
  assert.equal(status.readings.find(r=>r.component==='bthomesensor:202').type,'lightLevel');
  f.raw.status={value:0,last_updated_ts:f.now};g=group(f);
  assert.deepEqual(level(f).values,{LightLevel:0});assert.equal(level(f).fault,false);
 }
});

test('old and ZB groups use their own host attrs and Bluetooth address; unrelated unavailable components remain visible',()=>{
 const f=fixture(),oldAddress='11:22:33:44:55:66';
 f.sensor.sensorType='blu-motion';
 f.host.bthome.push({id:'older',name:'Older motion',deviceComponent:'bthomedevice:201',sensorType:'bthome'});
 f.snap.components.push({key:'bthomedevice:201',config:{addr:oldAddress},attrs:{model_id:5},status:{last_updated_ts:f.now}});
 for(const [key,obj,value,ts]of [['204',5,227,f.now],['205',1,80,f.now],['206',100,null,0],['207',33,true,f.now],['208',250,null,0]])f.snap.components.push({key:'bthomesensor:'+key,config:{addr:oldAddress,obj_id:obj},status:{value,last_updated_ts:ts}});
 const m=model(f.snap,f.host,f.now),groups=bthomeStatus(f.snap,m);
 assert.deepEqual(m.bluetooth[0].descriptors.find(d=>d.type==='lightLevel').values,{LightLevel:1});
 assert.equal(m.bluetooth[0].unsupportedKeys,undefined);assert.deepEqual(m.bluetooth[1].unsupportedKeys,['bthomesensor:206']);
 assert.equal(groups[0].readings.some(r=>r.component==='bthomesensor:206'),false);
 assert.equal(groups[1].readings.some(r=>r.component==='bthomesensor:202'||r.component==='bthomesensor:206'),false);
 assert.deepEqual(groups[1].readings.find(r=>r.component==='bthomesensor:204').values,{CurrentAmbientLightLevel:227});
 assert.deepEqual(groups[1].readings.find(r=>r.component==='bthomesensor:207').values,{MotionDetected:true});
 const unknown=groups[1].readings.find(r=>r.component==='bthomesensor:208');assert.ok(unknown);assert.equal(unknown.type,'unavailable');assert.equal(unknown.fault,true);
 // A previously modeled ordinal descriptor cannot be resurrected by dashboard fallback.
 m.bluetooth[1].descriptors.push({key:'bthomesensor:206',type:'lightLevel',metric:'LightLevel',unit:'',values:{LightLevel:1}});
 assert.equal(bthomeStatus(f.snap,m)[1].readings.some(r=>r.component==='bthomesensor:206'),false);
});

test('status sanitization preserves valid LightLevel metadata and strips unrelated lux/control fields',async()=>{
 const f=fixture();f.raw.status.value=0;
 const groups=bthomeStatus(f.snap,model(f.snap,f.host,f.now)),reading=groups[0].readings.find(r=>r.type==='lightLevel');
 Object.assign(reading.values,{CurrentAmbientLightLevel:300,On:true,cloudKey:'not-for-status'});
 reading.unit='lux'; // Cached/untrusted metadata cannot relabel a categorical level as a lux reading.
 const clean=sanitizeBthome(groups,true)[0].readings.find(r=>r.type==='lightLevel');
 assert.equal(clean.component,'bthomesensor:202');assert.equal(clean.metric,'LightLevel');assert.equal(clean.unit,'');assert.equal(clean.observedAt,f.now*1000);assert.deepEqual(clean.values,{LightLevel:0});assert.equal(clean.fault,false);
 const store=new StatusStore('',[f.host],20);store.save=async()=>{};await store.update(f.host.id,true,f.now*1000,[],[],groups);
 assert.deepEqual(store.devices.get(f.host.id).bthome[0].readings.find(r=>r.type==='lightLevel').values,{LightLevel:0});
 await store.update(f.host.id,false,f.now*1000+1000);const offline=store.devices.get(f.host.id).bthome[0].readings.find(r=>r.type==='lightLevel');assert.equal(offline.fault,true);assert.equal(offline.metric,'LightLevel');assert.deepEqual(offline.values,{});
});

test('status sanitizer independently rejects invalid categorical samples and does not fabricate zero',()=>{
 const f=fixture(),groups=bthomeStatus(f.snap,model(f.snap,f.host,f.now)),reading=groups[0].readings.find(r=>r.type==='lightLevel');
 for(const raw of [undefined,null,'0',true,1.5,3,-1,NaN,Infinity]){
  reading.values={LightLevel:raw};reading.fault=false;
  const clean=sanitizeBthome(groups,true)[0].readings.find(r=>r.type==='lightLevel');assert.equal(clean.fault,true,String(raw));assert.deepEqual(clean.values,{});assert.equal(clean.metric,'LightLevel');
 }
});

for(const version of ['1','2'])test('real Homebridge '+version+' exposes a read-only custom UINT8 sensor and recovers on the same service',async t=>{
 const apiModule=version==='2'?path.join(path.dirname(require.resolve('homebridge-v2')),'api.js'):'homebridge/lib/api';
 const {HomebridgeAPI}=require(apiModule),api=new HomebridgeAPI(),f=fixture(),calls=[];
 api.registerPlatformAccessories=()=>{};api.updatePlatformAccessories=()=>{};api.unregisterPlatformAccessories=()=>{};
 const p=new Platform({info(){},warn(){},error:assert.fail},{devices:[f.host]},api);t.after(()=>p.stop());
 const unit={config:f.host,accessories:[],counters:new Map(),writeTail:Promise.resolve(),client:{write:async()=>calls.push('write')}};
 const record=p.getRecord(unit,f.sensor,f.snap.info),key='su:bthomesensor:202';p.reconcile(unit,record,group(f).descriptors);
 const service=record.accessory.getServiceById(p.types.services.lightLevel,key),ch=service.getCharacteristic(p.types.chars.LightLevel);
 assert.ok(service);assert.equal(ch.props.format,'uint8');assert.equal(ch.props.minValue,0);assert.equal(ch.props.maxValue,2);assert.equal(ch.props.minStep,1);assert.deepEqual(ch.props.validValues,[0,1,2]);
 assert.ok(ch.props.perms.includes(api.hap.Perms.PAIRED_READ));assert.ok(ch.props.perms.includes(api.hap.Perms.NOTIFY));assert.ok(!ch.props.perms.includes(api.hap.Perms.PAIRED_WRITE));assert.equal(ch.setHandler,undefined);
 assert.equal(service.testCharacteristic(api.hap.Characteristic.CurrentAmbientLightLevel),false);assert.equal(record.accessory.getService(api.hap.Service.LightSensor),undefined);
 assert.notEqual(p.types.services.lightLevel.UUID,p.types.services.weather.UUID);assert.notEqual(ch.UUID,p.types.chars.AnalogValue.UUID);
 for(const [name,Type]of Object.entries(p.types.services))if(name!=='lightLevel')assert.notEqual(service.UUID,Type.UUID,name);
 for(const [name,Type]of Object.entries(p.types.chars))if(name!=='LightLevel'&&Type?.UUID)assert.notEqual(ch.UUID,Type.UUID,name);
 for(const raw of [1,2,0]){f.raw.status.value=raw;p.reconcile(unit,record,group(f).descriptors);assert.equal(await ch.handleGetRequest(),raw);assert.equal(service.getCharacteristic(api.hap.Characteristic.StatusFault).value,0);}
 for(const change of [()=>f.raw.status.value=null,()=>{f.raw.status.value=1;f.raw.status.last_updated_ts=f.now-86401;},()=>f.raw.status.last_updated_ts=f.now+6]){
  change();p.reconcile(unit,record,group(f).descriptors);assert.equal(record.accessory.getServiceById(p.types.services.lightLevel,key),service);assert.equal(service.getCharacteristic(api.hap.Characteristic.StatusFault).value,1);await assert.rejects(ch.handleGetRequest());
 }
 f.raw.status={value:0,last_updated_ts:f.now};p.reconcile(unit,record,group(f).descriptors);assert.equal(await ch.handleGetRequest(),0);assert.equal(record.accessory.getServiceById(p.types.services.lightLevel,key),service);assert.equal(calls.length,0);
});

for(const version of ['1','2'])test('real Homebridge '+version+' removes only cached unsupported light-level services after identifying the original Motion',t=>{
 const apiModule=version==='2'?path.join(path.dirname(require.resolve('homebridge-v2')),'api.js'):'homebridge/lib/api';
 const {HomebridgeAPI}=require(apiModule),api=new HomebridgeAPI();
 api.registerPlatformAccessories=()=>{};api.updatePlatformAccessories=()=>{};api.unregisterPlatformAccessories=()=>{};
 for(const tileMode of ['grouped','separate']){
  const f=fixture();f.host.tileMode=tileMode;
  const p=new Platform({info(){},warn(){},error:assert.fail},{devices:[f.host]},api);t.after(()=>p.stop());
  const unit={config:f.host,accessories:[],counters:new Map(),writeTail:Promise.resolve()};
  p.syncAccessories(unit,f.snap,model(f.snap,f.host,f.now));
  const record=unit.accessories.find(r=>r.bluetooth),key='su:bthomesensor:202';
  const original=record.accessory.getServiceById(p.types.services.lightLevel,key);assert.ok(original);
  const motion=record.accessory.getServiceById(p.types.services.motion,'su:bthomesensor:201');assert.ok(motion);
  // A transiently missing supported component continues to fault in place.
  const saved=f.snap.components.splice(3,1)[0];p.syncAccessories(unit,f.snap,model(f.snap,f.host,f.now));
  assert.equal(record.accessory.getServiceById(p.types.services.lightLevel,key),original);
  f.snap.components.push(saved);f.snap.components[0].attrs.model_id=5;
  p.syncAccessories(unit,f.snap,model(f.snap,f.host,f.now));
  assert.equal(record.accessory.getServiceById(p.types.services.lightLevel,key),undefined);
  assert.equal(record.states.has('bthomesensor:202'),false);
  assert.equal(record.accessory.getServiceById(p.types.services.motion,'su:bthomesensor:201'),motion);
 }
});

test('shading-host sensor reconciliation drops the same explicit unsupported key without changing the Shelly component',async t=>{
 const {HomebridgeAPI}=require('homebridge/lib/api'),{ShadingBthome}=require('../lib/shading-bthome'),api=new HomebridgeAPI(),f=fixture();
 f.now=Date.now()/1000;for(const c of f.snap.components)c.status.last_updated_ts=f.now;
 api.registerPlatformAccessories=()=>{};api.updatePlatformAccessories=()=>{};api.unregisterPlatformAccessories=()=>{};
 const d={...f.host,deviceType:'roller'},p=new ShadingBthome({info(){},warn(){},error:assert.fail},{shading:{devices:[d]}},api);t.after(()=>p.stop());
 let reads=0;const runtime={config:d,client:{snapshotComponents:async()=>{reads++;return f.snap;},call:assert.fail}};
 p.attach(runtime);await p.poll(runtime);
 const record=p.units.get(d.id).accessories[0],key='su:bthomesensor:202';assert.ok(record.accessory.getServiceById(p.types.services.lightLevel,key));
 f.snap.components[0].attrs.model_id=5;f.raw.status={value:null,last_updated_ts:0};await p.poll(runtime);
 assert.equal(record.accessory.getServiceById(p.types.services.lightLevel,key),undefined);
 assert.equal(runtime.bthomeStatus.bthome[0].readings.some(r=>r.component==='bthomesensor:202'),false);
 assert.equal(f.snap.components.includes(f.raw),true);assert.equal(reads,2);
});

test('an initially unavailable categorical sensor has its own faulting HAP characteristic, never a successful default zero',async t=>{
 const {HomebridgeAPI}=require('homebridge/lib/api'),api=new HomebridgeAPI(),f=fixture();f.raw.status.value=null;
 api.registerPlatformAccessories=()=>{};api.updatePlatformAccessories=()=>{};api.unregisterPlatformAccessories=()=>{};
 const p=new Platform({info(){},warn(){},error:assert.fail},{devices:[f.host]},api);t.after(()=>p.stop());const unit={config:f.host,accessories:[],counters:new Map(),writeTail:Promise.resolve()};const record=p.getRecord(unit,f.sensor,f.snap.info);p.reconcile(unit,record,group(f).descriptors);
 const service=record.accessory.getServiceById(p.types.services.lightLevel,'su:bthomesensor:202');assert.ok(service);assert.equal(service.getCharacteristic(api.hap.Characteristic.StatusFault).value,1);await assert.rejects(service.getCharacteristic(p.types.chars.LightLevel).handleGetRequest());
});

test('one ordinary host poll carries ordinal light feedback into status even when the device is hidden from HomeKit',async t=>{
 const {HomebridgeAPI}=require('homebridge/lib/api'),api=new HomebridgeAPI(),f=fixture();f.host.homekitEnabled=false;f.now=Date.now()/1000;
 for(const c of f.snap.components)c.status.last_updated_ts=f.now;
 f.raw.status.value=0;api.registerPlatformAccessories=()=>assert.fail('hidden sensor must not register in HomeKit');api.updatePlatformAccessories=()=>{};api.unregisterPlatformAccessories=()=>{};
 const p=new Platform({info(){},warn(){},error:assert.fail},{devices:[f.host]},api);p.running=true;p.statusStore=new StatusStore('',[f.host],20);p.statusStore.save=async()=>{};
 let requests=0;const unit={config:f.host,accessories:[],counters:new Map(),writeTail:Promise.resolve(),failures:0,client:{snapshot:async()=>{requests++;return f.snap;},write:assert.fail}};
 t.after(()=>{p.running=false;clearTimeout(unit.timer);p.stop();});
 await p.poll(unit);let reading=p.statusStore.devices.get(f.host.id).bthome[0].readings.find(r=>r.type==='lightLevel');assert.equal(requests,1);assert.deepEqual(reading.values,{LightLevel:0});assert.equal(reading.metric,'LightLevel');assert.equal(reading.unit,'');assert.equal(reading.fault,false);
 f.raw.status.value=null;await p.poll(unit);reading=p.statusStore.devices.get(f.host.id).bthome[0].readings.find(r=>r.type==='lightLevel');assert.equal(requests,2);assert.equal(reading.fault,true);assert.equal(reading.component,'bthomesensor:202');assert.deepEqual(reading.values,{});
});
