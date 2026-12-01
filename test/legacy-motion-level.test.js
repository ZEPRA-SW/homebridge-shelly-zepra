'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {model}=require('../engines/universal/lib/model');
const {bthomeStatus}=require('../engines/universal/lib/bthome-status');
const {sanitizeBthome,target}=require('../engines/universal/lib/status');
const M=require('../homebridge-ui/public/scene-model');
const {rows}=require('../homebridge-ui/public/devices/overview');
const {Platform}=require('../engines/universal');

// Reproduce the two devices in the user's snapshot; the addresses are test data.
function fixture(){
 const now=Date.now()/1000,zbAddress='aa:bb:11:22:33:44',oldAddress='aa:bb:55:66:77:88';
 const host={id:'pro4',name:'Pro 4PM',host:'192.0.2.37',shellyDeviceId:'aabbccddeeff',generation:'rpc',channels:[],inputs:[],bthome:[
  {id:'motion-zb',name:'Motion ZB',deviceComponent:'bthomedevice:200',sensorType:'blu-motion'},
  {id:'motion-old',name:'Motion classic',deviceComponent:'bthomedevice:201',sensorType:'blu-motion'},
 ]};
 const sensor=(id,addr,obj_id,value,ts=now)=>({key:'bthomesensor:'+id,config:{addr,obj_id,idx:0},status:{value,last_updated_ts:ts}});
 const snap={gen:2,info:{mac:host.shellyDeviceId,app:'Pro4PM',profile:'switch',ver:'2.1.1'},status:{},settings:{},components:[
  {key:'bthomedevice:200',attrs:{model_id:19},config:{addr:zbAddress},status:{last_updated_ts:now}},
  {key:'bthomedevice:201',attrs:{model_id:5},config:{addr:oldAddress},status:{last_updated_ts:now}},
  sensor(200,zbAddress,1,100),sensor(201,zbAddress,33,false),sensor(202,zbAddress,100,1),
  sensor(203,oldAddress,1,93),sensor(204,oldAddress,5,227),sensor(205,oldAddress,33,false),
  sensor(206,oldAddress,100,null,0),sensor(207,oldAddress,999,null,0),sensor(208,oldAddress,2,18),
 ]};
 const config={devices:[host],shading:{devices:[]}},groups=()=>sanitizeBthome(bthomeStatus(snap,model(snap,host,now)),true);
 const data=()=>({devicesMaxAge:30000,devices:[{target:target(host),online:true,checkedAt:now*1000,bthome:groups()}],shading:[]});
 return {now,host,snap,config,groups,data,find:id=>snap.components.find(c=>c.key===id)};
}

test('known classic Motion hides only object100 while preserving the mixed ZB/legacy status and Scene pipeline',()=>{
 const f=fixture(),before=JSON.stringify(f.snap),modeled=model(f.snap,f.host,f.now),zb=modeled.bluetooth[0],old=modeled.bluetooth[1];
 assert.deepEqual(zb.descriptors.find(d=>d.key==='bthomesensor:202').values,{LightLevel:1});
 assert.equal(old.descriptors.some(d=>d.key==='bthomesensor:206'),false);
 assert.equal(old.descriptors.find(d=>d.key==='bthomesensor:204').values.CurrentAmbientLightLevel,227);
 assert.equal(old.descriptors.find(d=>d.key==='bthomesensor:203').values.BatteryLevel,93);
 assert.equal(old.descriptors.find(d=>d.key==='bthomesensor:205').values.MotionDetected,false);
 const groups=f.groups(),oldReadings=groups[1].readings;
 assert.equal(oldReadings.some(r=>r.component==='bthomesensor:206'),false,'status fallback must not resurrect the suppressed component as unavailable');
 assert.ok(oldReadings.some(r=>r.component==='bthomesensor:207'&&r.type==='unavailable'&&r.fault),'unmapped non-light components stay visible');
 assert.equal(sanitizeBthome(groups,false)[1].readings.some(r=>r.component==='bthomesensor:206'),false,'going offline cannot recreate the phantom');
 const overview=rows(f.host,f.data().devices[0],true);assert.ok(!overview.some(row=>row.component==='bthomesensor:206'));
 assert.ok(overview.some(row=>row.component==='bthomesensor:204'&&row.values.CurrentAmbientLightLevel===227));
 const sources=M.sources(f.config,f.data()),level=sources.filter(s=>s.metric==='LightLevel');
 assert.equal(level.length,1);assert.equal(level[0].sensorId,'motion-zb');assert.equal(level[0].component,'bthomesensor:202');
 assert.ok(sources.some(s=>s.sensorId==='motion-old'&&s.component==='bthomesensor:204'&&s.metric==='CurrentAmbientLightLevel'));
 assert.equal(M.sourceReading(f.config,f.data(),{area:'devices',deviceId:f.host.id,sensorId:'motion-old',component:'bthomesensor:206',metric:'LightLevel'},f.now*1000),null);
 assert.equal(JSON.stringify(f.snap),before,'plugin filtering must not mutate or remove actual Shelly components');
});

test('model_id5 suppression is capability-specific, not a heuristic for empty values, component numbers or configured sensor type',()=>{
 const f=fixture(),raw=f.find('bthomesensor:206');
 for(const value of [0,1,2,null]){
  raw.status={value,last_updated_ts:f.now};assert.equal(f.groups()[1].readings.some(r=>r.component===raw.key),false,'known unsupported object100 remains hidden even with a plausible value');
 }
 for(const attrs of [undefined,{}, {model_id:null},{model_id:'5'},{model_id:19},{model_id:999}]){
  f.find('bthomedevice:201').attrs=attrs;raw.status={value:null,last_updated_ts:0};
  const group=f.groups()[1],reading=group.readings.find(r=>r.component==='bthomesensor:206');
  assert.ok(reading,'unknown or ZB capability retains generic mapping');assert.equal(reading.type,'lightLevel');assert.equal(reading.fault,true);assert.deepEqual(reading.values,{});
  assert.ok(group.readings.some(r=>r.component==='bthomesensor:207'&&r.type==='unavailable'));
 }
 f.find('bthomedevice:201').attrs={model_id:19};raw.status={value:0,last_updated_ts:f.now};
 assert.deepEqual(f.groups()[1].readings.find(r=>r.component===raw.key).values,{LightLevel:0},'ZB detected by metadata still works with the legacy blu-motion configuration');
});

for(const version of ['1','2'])test('Homebridge '+version+' removes a previously cached unsupported classic light service while retaining ZB and genuinely missing services',async t=>{
 const apiModule=version==='2'?path.join(path.dirname(require.resolve('homebridge-v2')),'api.js'):'homebridge/lib/api';
 const {HomebridgeAPI}=require(apiModule),api=new HomebridgeAPI(),f=fixture(),writes=[];
 api.registerPlatformAccessories=()=>{};api.updatePlatformAccessories=()=>{};api.unregisterPlatformAccessories=()=>{};
 const platform=new Platform({info(){},warn(){},error:assert.fail},{devices:[f.host]},api);t.after(()=>platform.stop());
 const unit={config:f.host,accessories:[],counters:new Map(),writeTail:Promise.resolve(),client:{write:async()=>writes.push('unexpected')}};
 // Simulate the cached service produced before the authoritative capability was available.
 delete f.find('bthomedevice:201').attrs;f.find('bthomesensor:206').status={value:1,last_updated_ts:f.now};
 platform.syncAccessories(unit,f.snap,model(f.snap,f.host,f.now));
 const old=unit.accessories.find(r=>r.bluetooth?.id==='motion-old'),zb=unit.accessories.find(r=>r.bluetooth?.id==='motion-zb');
 const cached=old.accessory.getServiceById(platform.types.services.lightLevel,'su:bthomesensor:206');assert.ok(cached);
 const retainedTemperature=old.accessory.getServiceById(api.hap.Service.TemperatureSensor,'su:bthomesensor:208');assert.ok(retainedTemperature);
 f.find('bthomedevice:201').attrs={model_id:5};f.find('bthomesensor:206').status={value:null,last_updated_ts:0};f.find('bthomesensor:208').status={};
 const modeled=model(f.snap,f.host,f.now);platform.syncAccessories(unit,f.snap,modeled);
 assert.equal(old.accessory.getServiceById(platform.types.services.lightLevel,'su:bthomesensor:206'),undefined,'cache must not keep an unsupported custom sensor as unavailable');
 assert.equal(old.states.has('bthomesensor:206'),false);
 assert.equal(old.accessory.getServiceById(api.hap.Service.LightSensor,'su:bthomesensor:204').getCharacteristic(api.hap.Characteristic.CurrentAmbientLightLevel).value,227);
 assert.equal(old.accessory.getServiceById(api.hap.Service.Battery,'su:bthomesensor:203').getCharacteristic(api.hap.Characteristic.BatteryLevel).value,93);
 assert.equal(old.accessory.getServiceById(api.hap.Service.MotionSensor,'su:bthomesensor:205').getCharacteristic(api.hap.Characteristic.MotionDetected).value,false);
 assert.equal(old.accessory.getServiceById(api.hap.Service.TemperatureSensor,'su:bthomesensor:208'),retainedTemperature,'genuinely missing cached sensors retain their faulting service');
 await assert.rejects(retainedTemperature.getCharacteristic(api.hap.Characteristic.CurrentTemperature).handleGetRequest());
 const level=zb.accessory.getServiceById(platform.types.services.lightLevel,'su:bthomesensor:202');assert.ok(level);
 const characteristic=level.getCharacteristic(platform.types.chars.LightLevel);assert.equal(await characteristic.handleGetRequest(),1);assert.equal(characteristic.setHandler,undefined);
 assert.equal(writes.length,0);
});
