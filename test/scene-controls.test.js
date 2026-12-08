'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {SceneEngine,SceneStore}=require('../lib/scenes'),{SceneControls}=require('../lib/scene-controls'),M=require('../homebridge-ui/public/scene-model');
const apiModule=process.env.SHELLY_HOMEBRIDGE_VERSION==='2'?path.join(path.dirname(require.resolve('homebridge-v2')),'api.js'):'homebridge/lib/api';
const {HomebridgeAPI}=require(apiModule);
const config={language:'de',devices:[{id:'a',name:'A',channels:[{component:'switch:0',type:'light'}]},{id:'b',name:'B',channels:[{component:'switch:0',type:'light'}]}],shading:{timeZone:'UTC',devices:[{id:'blind',name:'Blind',deviceType:'raffstore',sunAutomation:{enabled:true},windProtection:true}]}};
const source={area:'devices',deviceId:'a',component:'switch:0',metric:'On'},action={area:'devices',deviceId:'b',component:'switch:0',property:'On',value:true};
const rule=(extra={})=>({id:'s',name:'Scene',mode:'on',condition:{kind:'manual'},homekitControl:{type:'button'},actions:[action],cooldownSeconds:60,...extra});
function setup(t,scene=rule(),options={}){
 let now=Date.parse('2026-11-12T13:00:00Z'),reading={value:true,observedAt:now};const calls=[],log={info(){},warn(){},error:assert.fail},store=options.store||new SceneStore(),engine=new SceneEngine({config:{...config,scenes:[scene]},store,observe:()=>reading,execute:async(a,allowed)=>{if(!allowed())throw Error('blocked');calls.push({...a});},log,now:()=>now,...options});engine.running=true;
 const api=new HomebridgeAPI(),registered=[],removed=[];api.registerPlatformAccessories=(_p,_n,a)=>registered.push(...a);api.unregisterPlatformAccessories=(_p,_n,a)=>removed.push(...a);api.updatePlatformAccessories=()=>{};
 const controls=new SceneControls({api,config:{...config,scenes:[scene]},store,engine,log,debounceMs:10,buttonResetMs:20});controls.launch();t.after(()=>{controls.close();engine.stop();});
 return {scene,engine,store,calls,controls,api,registered,removed,entry:controls.entries.get(scene.id),advance(ms){now+=ms;},set(value,observedAt=now){reading=value===null?null:{value,observedAt};}};
}
const numeric={...action,property:'Brightness',value:25,valueSource:'control'};
test('only an entire manual root is valid; control-bound values require a slider and valid fallback',()=>{
 assert.doesNotThrow(()=>M.validate([rule()],config));
 for(const condition of [{kind:'group',operator:'and',children:[{kind:'manual'}]},{kind:'manual',source}])assert.throws(()=>M.validate([rule({condition})],config),/einzelne/);
 assert.throws(()=>M.validate([rule({homekitControl:undefined})],config),/benötigt/);
 assert.throws(()=>M.validate([rule({actions:[{...action,condition:{kind:'manual'}}]})],config),/einzelne/);
 for(const type of ['button','switch'])assert.throws(()=>M.validate([rule({homekitControl:{type},actions:[numeric]})],config),/Reglerwert/);
 for(const a of [{...numeric,value:'20'},{...numeric,value:-1},{...numeric,value:101},{...action,valueSource:'control'},{...numeric,valueSource:'other'}])assert.throws(()=>M.validate([rule({homekitControl:{type:'dimmer'},actions:[a]})],config));
 assert.doesNotThrow(()=>M.validate([rule({homekitControl:{type:'cover'},actions:[numeric]})],config));
});
test('manual roots never start at launch or tick and expose their waiting condition state',async t=>{
 const s=setup(t);await s.engine.tick();await s.engine.tick();assert.equal(s.calls.length,0);assert.equal(s.store.states.s.conditionState,'manual');
 const r=s.engine.trigger('s');assert.equal(r.accepted,true);await r.completion;assert.equal(s.calls.length,1);assert.equal(s.store.states.s.phase,'done');assert.ok(s.store.states.s.events.some(e=>e.message==='Über Apple Home ausgelöst'));
});
test('manual admission respects Off, schedule, unknown sources and confirmation duration',async t=>{
 const off=setup(t,rule({mode:'off'}));assert.throws(()=>off.engine.trigger('s'),/deaktiviert/);assert.equal(off.calls.length,0);await off.engine.tick();assert.equal(off.store.states.s.conditionState,'inactive');
 const planned=setup(t,rule({mode:'schedule',schedule:{start:'14:00',end:'15:00',days:[4]}}));assert.throws(()=>planned.engine.trigger('s'),/Zeitplans/);
 const s=setup(t,rule({condition:{kind:'status',source,operator:'eq',value:true,holdSeconds:5}}));s.set(null);assert.throws(()=>s.engine.trigger('s'),/nicht bestätigt/);s.set(true);assert.throws(()=>s.engine.trigger('s'),/nicht bestätigt/);s.advance(5000);assert.throws(()=>s.engine.trigger('s'),/nicht bestätigt/);s.set(true);await s.engine.trigger('s').completion;assert.equal(s.calls.length,1);
});
test('manual starts preserve automatic cooldown history and are not themselves blocked by it',async t=>{
 const s=setup(t,rule({condition:{kind:'status',source,operator:'eq',value:true}}));s.store.states.s={lastRun:s.engine.now()-59000};s.set(false);await s.engine.tick();s.set(true);await s.engine.trigger('s').completion;await s.engine.trigger('s').completion;assert.equal(s.calls.length,2);
 s.set(false);await s.engine.tick();s.advance(1500);s.set(true);await s.engine.tick();assert.equal(s.calls.length,3);s.set(false);await s.engine.tick();s.set(true);await s.engine.tick();assert.equal(s.calls.length,3);
});
test('manual group clock permissions expire after the same minute deadline as automatic clocks',async t=>{
 let guard;const s=setup(t,rule({condition:{kind:'group',operator:'and',children:[{kind:'time',time:'13:00',days:[4]}]}}),{execute:async(_a,allowed)=>{guard=allowed;}});await s.engine.trigger('s').completion;assert.equal(guard(),true);s.advance(61000);assert.equal(guard(),false);
});
test('one immutable control-value snapshot is used for all steps, with no in-flight replay',async t=>{
 let release;const values=[];const s=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric,numeric]}),{execute:async a=>{values.push(a.value);if(values.length===1)await new Promise(r=>release=r);}});
 const first=s.engine.trigger('s',{controlValue:40});assert.equal(first.accepted,true);assert.equal(s.engine.trigger('s',{controlValue:70}).accepted,false);await assert.rejects(s.controls.slider(s.entry,80));release();await first.completion;assert.deepEqual(values,[40,40]);await new Promise(r=>setTimeout(r,20));assert.deepEqual(values,[40,40]);
});
test('normal automatic runs use the configured numeric fallback instead of a remembered slider value',async t=>{
 const s=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric],condition:{kind:'status',source,operator:'eq',value:true}}));s.set(false);await s.engine.tick();s.set(true);await s.engine.trigger('s',{controlValue:80}).completion;await s.engine.tick();assert.deepEqual(s.calls.map(a=>a.value),[80,25]);
});
test('manual starts share the global command budget and bounded protocol; rejected requests do not replay',async t=>{
 const s=setup(t);for(let n=0;n<30;n++)await s.engine.trigger('s').completion;assert.equal(s.calls.length,30);assert.throws(()=>s.engine.trigger('s'),/Aktionsgrenze/);assert.equal(s.store.states.s.events.length,10);s.advance(61000);await s.engine.tick();assert.equal(s.calls.length,30);
});
test('manual runs skip restoration even when restoreOnReset is enabled and Off does not cancel later steps',async t=>{
 let release;const values=[];const s=setup(t,rule({homekitControl:{type:'switch'},restoreOnReset:true,actions:[action,{...action,value:false}]}),{inspect:()=>{throw Error('manual control must not capture reset');},execute:async a=>{values.push(a.value);if(values.length===1)await new Promise(r=>release=r);}});
 await s.controls.on(s.entry,true);await s.controls.on(s.entry,false);assert.equal(s.store.states.s.control.on,false);release();await new Promise(r=>setImmediate(r));assert.deepEqual(values,[true,false]);assert.equal(s.store.states.s.reset,undefined);
});
test('real HAP momentary On bursts start once, reset promptly and a later deliberate press starts again',async t=>{
 const s=setup(t),on=s.entry.service.getCharacteristic(s.api.hap.Characteristic.On);await Promise.all([on.handleSetRequest(true,undefined),on.handleSetRequest(true,undefined),on.handleSetRequest(true,undefined)]);assert.equal(s.calls.length,1);await new Promise(r=>setTimeout(r,30));assert.equal(await on.handleGetRequest(undefined),false);await on.handleSetRequest(true,undefined);assert.equal(s.calls.length,2);
});
test('a latching switch persists, duplicate On does not execute twice and Off has no counter-action',async t=>{
 const s=setup(t,rule({homekitControl:{type:'switch'}}));await s.controls.on(s.entry,true);await s.controls.on(s.entry,true);assert.equal(s.calls.length,1);assert.equal(s.store.states.s.control.on,true);await s.controls.on(s.entry,false);assert.equal(s.calls.length,1);await s.controls.on(s.entry,true);assert.equal(s.calls.length,2);
 const engine=new SceneEngine({config:{...config,scenes:[s.scene]},store:s.store,observe:()=>null,execute:assert.fail,log:{info(){},warn(){},error:assert.fail}});engine.running=true;await engine.tick();assert.equal(s.store.states.s.control.on,true);engine.stop();
});
test('sliders debounce their last value and merge separate dimmer On/Brightness without duplicate writes',async t=>{
 const s=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric]}));await Promise.all([s.controls.slider(s.entry,20),s.controls.slider(s.entry,60),s.controls.on(s.entry,true)]);assert.deepEqual(s.calls.map(a=>a.value),[60]);await s.controls.slider(s.entry,60);assert.equal(s.calls.length,1);await s.controls.on(s.entry,false);assert.deepEqual(s.calls.map(a=>a.value),[60,0]);await s.controls.on(s.entry,true);assert.deepEqual(s.calls.map(a=>a.value),[60,0,60]);
});
test('an explicit pending zero survives a companion On write; a failed value can be deliberately retried',async t=>{
 let fail=false;const values=[];const s=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric]}),{execute:async a=>{values.push(a.value);if(fail)throw Error('offline');}});
 await Promise.all([s.controls.slider(s.entry,0),s.controls.on(s.entry,true)]);assert.deepEqual(values,[0]);fail=true;await s.controls.slider(s.entry,40);await new Promise(r=>setImmediate(r));assert.equal(s.store.states.s.phase,'aborted');fail=false;await s.controls.slider(s.entry,40);assert.deepEqual(values,[0,40,40]);s.advance(1000);await s.controls.slider(s.entry,40);assert.deepEqual(values,[0,40,40,40]);
});
test('bad control values and persistence failures never become writes or healthy local switch states',async t=>{
 const s=setup(t,rule({homekitControl:{type:'switch'}}));s.store.save=()=>{throw Error('disk failed');};await assert.rejects(s.controls.on(s.entry,true));assert.equal(s.calls.length,0);assert.equal(s.store.states.s.control,undefined);
 const slider=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric]}));for(const value of ['50',null,NaN,-1,101])assert.throws(()=>slider.controls.slider(slider.entry,value));assert.equal(slider.calls.length,0);
});
test('cover feedback comes only from actual matching position readings, never a requested target',async t=>{
 const a={area:'shading',deviceId:'blind',property:'position',value:20,valueSource:'control'};let reading={value:31,observedAt:Date.now()};const s=setup(t,rule({homekitControl:{type:'cover'},actions:[a,a]}),{inspect:()=>reading});const C=s.api.hap.Characteristic;
 await s.controls.slider(s.entry,80);assert.equal(await s.entry.service.getCharacteristic(C.CurrentPosition).handleGetRequest(undefined),31);assert.equal(await s.entry.service.getCharacteristic(C.TargetPosition).handleGetRequest(undefined),80);reading=null;await assert.rejects(s.entry.service.getCharacteristic(C.CurrentPosition).handleGetRequest(undefined));
});
test('stable Scene IDs reuse their HAP UUID; type changes remove obsolete services and disabled controls are pruned',t=>{
 const s=setup(t,rule({homekitControl:{type:'switch'}})),a=s.entry.accessory,uuid=a.UUID;const next=new SceneControls({api:s.api,config:{...config,scenes:[rule({name:'Renamed',homekitControl:{type:'dimmer'}})]},store:s.store,engine:s.engine,log:{warn(){}}});next.configureAccessory(a);next.launch();assert.equal(next.entries.get('s').accessory.UUID,uuid);assert.ok(a.getService(s.api.hap.Service.Lightbulb));assert.equal(a.getService(s.api.hap.Service.Switch),undefined);next.close();const empty=new SceneControls({api:s.api,config:{scenes:[]},store:s.store,engine:s.engine});empty.configureAccessory(a);empty.launch();assert.ok(s.removed.includes(a));empty.close();
});
test('pending slider writes are discarded on shutdown and never sent after restart',async t=>{
 const s=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric]}));const pending=s.controls.slider(s.entry,75);s.controls.close();await assert.rejects(pending);await new Promise(r=>setTimeout(r,20));assert.equal(s.calls.length,0);
});
test('too many pending slider callbacks are rejected without stranding accepted debounce callbacks',async t=>{
 const s=setup(t,rule({homekitControl:{type:'dimmer'},actions:[numeric]})),pending=[];for(let i=0;i<64;i++)pending.push(s.controls.slider(s.entry,i));await assert.rejects(s.controls.slider(s.entry,90));await Promise.all(pending);assert.deepEqual(s.calls.map(a=>a.value),[63]);
});
test('control switch state and aborted runs survive actual disk restart without dispatch',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'zepra-control-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const store=new SceneStore(directory);store.states.s={control:{on:true},phase:'wait',events:[]};store.save();const restored=new SceneStore(directory);const s=setup(t,rule({homekitControl:{type:'switch'}}),{store:restored});await s.engine.tick();assert.equal(s.calls.length,0);assert.equal(s.store.states.s.control.on,true);assert.equal(s.store.states.s.phase,'aborted');
});
