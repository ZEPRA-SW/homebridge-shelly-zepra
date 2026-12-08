'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const apiModule=process.env.SHELLY_HOMEBRIDGE_VERSION==='2'?path.join(path.dirname(require.resolve('homebridge-v2')),'api.js'):'homebridge/lib/api';
const {HomebridgeAPI}=require(apiModule),{Platform}=require('../engines/universal'),{model}=require('../engines/universal/lib/model'),{device,rpc,bthome}=require('../engines/universal/test/fixtures');

function fixture(t,{pending=false,bluetooth=false}={}){
 const api=new HomebridgeAPI(),registered=[],removed=[],status=[],warnings=[];
 api.registerPlatformAccessories=(_plugin,_platform,accessories)=>registered.push(...accessories);
 api.unregisterPlatformAccessories=(_plugin,_platform,accessories)=>removed.push(...accessories);
 api.updatePlatformAccessories=()=>{};
 const config={...device(),tileMode:'grouped'},snapshot=rpc();
 if(bluetooth){const sensor=bthome();config.bthome=[{...sensor.config,staleAfter:60}];snapshot.components=sensor.components;for(const component of snapshot.components)component.status.last_updated_ts=Date.now()/1000;}
 const platform=new Platform({info(){},warn(){},error(){}},{devices:[config]},api),calls={snapshots:0,writes:0};
 let fail=false,release;
 const client={async snapshot(){calls.snapshots++;if(fail)throw Error('fixture snapshot unavailable');if(pending&&calls.snapshots===1)await new Promise(resolve=>release=resolve);return structuredClone(snapshot);},async write(){calls.writes++;throw Error('no device writes allowed');}};
 const seed={config,accessories:[],counters:new Map(),writeTail:Promise.resolve(),client};
 platform.syncAccessories(seed,snapshot,model(snapshot,config));
 for(const record of seed.accessories)for(const service of record.accessory.services)service.on('characteristic-warning',warning=>warnings.push(warning));
 const cached=seed.accessories.map(record=>record.accessory),outlet=cached[0].getServiceById(api.hap.Service.Outlet,'su:switch:0');
 platform.makeStatusStore=()=>({save(){},update(...args){status.push(args);},stop(){}});platform.makeClient=()=>client;
 let initial;const original=platform.poll.bind(platform);platform.poll=unit=>(initial=original(unit));platform.launch();
 t.after(()=>{platform.stop();release?.();});
 return{api,platform,config,snapshot,calls,cached,outlet,registered,removed,status,warnings,initial:()=>initial,release:()=>release?.(),fail:value=>fail=value,unit:()=>platform.units.get(config.id),poll:()=>platform.poll(platform.units.get(config.id))};
}
const read=(service,Type)=>service.getCharacteristic(Type).handleGetRequest(undefined);
const unavailable=(service,Type)=>assert.rejects(read(service,Type),error=>error===-70402||error?.hapStatus===-70402||error?.message?.includes('-70402'));

test('cached outlet auxiliary getters recover after a successful read without replacing its HomeKit identity',async t=>{
 const f=fixture(t,{pending:true}),C=f.api.hap.Characteristic,uuid=f.cached[0].UUID;
 assert.equal(await read(f.outlet,C.StatusFault),1,'pending startup must not claim healthy cached state');
 await unavailable(f.outlet,C.On);await unavailable(f.outlet,C.OutletInUse);
 f.release();await f.initial();
 assert.equal(f.status.at(-1)[1],true);assert.equal(f.unit().accessories[0].offline,false);
 assert.equal(f.unit().accessories[0].accessory,f.cached[0]);assert.equal(f.unit().accessories[0].accessory.UUID,uuid);
 assert.equal(await read(f.outlet,C.On),true);assert.equal(await read(f.outlet,C.OutletInUse),true);assert.equal(await read(f.outlet,C.StatusFault),0);
 assert.deepEqual(f.warnings,[],'healthy auxiliary reads emit no HAP warnings');
 assert.equal(f.registered.length,f.cached.length);assert.equal(f.removed.length,0);assert.equal(f.calls.snapshots,1);assert.equal(f.calls.writes,0);
});

test('cached outlet preserves real read errors and recovers on the same service through repeated outages',async t=>{
 const f=fixture(t);await f.initial();const C=f.api.hap.Characteristic;
 for(const output of [false,true]){
  f.fail(true);await f.poll();
  assert.equal(f.status.at(-1)[1],false);assert.equal(await read(f.outlet,C.StatusFault),1);
  await unavailable(f.outlet,C.On);await unavailable(f.outlet,C.OutletInUse);
  f.fail(false);f.snapshot.status['switch:0'].output=output;await f.poll();
  assert.equal(f.status.at(-1)[1],true);assert.equal(await read(f.outlet,C.StatusFault),0);
  assert.equal(await read(f.outlet,C.On),output);assert.equal(await read(f.outlet,C.OutletInUse),output);
  assert.equal(f.unit().accessories[0].accessory,f.cached[0]);assert.equal(f.cached[0].getServiceById(f.api.hap.Service.Outlet,'su:switch:0'),f.outlet);
 }
 assert.deepEqual(f.warnings,[]);assert.equal(f.removed.length,0);assert.equal(f.calls.writes,0);
});

test('cached sensor StatusFault follows stale and missing descriptors without fabricating valid readings',async t=>{
 const f=fixture(t,{bluetooth:true});await f.initial();const C=f.api.hap.Characteristic,record=f.unit().accessories.find(record=>record.bluetooth),accessory=record.accessory;
 const service=accessory.getServiceById(f.api.hap.Service.TemperatureSensor,'su:bthomesensor:207'),component=f.snapshot.components.find(component=>component.key==='bthomesensor:207');
 assert.ok(service);assert.ok(Math.abs(await read(service,C.CurrentTemperature)-22.7)<1e-8);assert.equal(await read(service,C.StatusFault),0);
 component.status.last_updated_ts=Date.now()/1000-61;await f.poll();
 assert.equal(f.status.at(-1)[1],true,'healthy host does not make an expired sensor reading valid');
 assert.equal(await read(service,C.StatusFault),1);await unavailable(service,C.CurrentTemperature);
 assert.equal(await read(f.outlet,C.StatusFault),0);assert.equal(await read(f.outlet,C.OutletInUse),true);
 f.snapshot.components=f.snapshot.components.filter(current=>current!==component);await f.poll();
 assert.equal(await read(service,C.StatusFault),1);await unavailable(service,C.CurrentTemperature);
 component.status={value:0,last_updated_ts:Date.now()/1000};f.snapshot.components.push(component);await f.poll();
 assert.equal(record.accessory,accessory);assert.equal(accessory.getServiceById(f.api.hap.Service.TemperatureSensor,'su:bthomesensor:207'),service);
 assert.equal(await read(service,C.StatusFault),0);assert.equal(await read(service,C.CurrentTemperature),0,'fresh actual zero remains visible');
 assert.deepEqual(f.warnings,[]);assert.equal(f.removed.length,0);assert.equal(f.calls.writes,0);
});
