'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../homebridge-ui/public/scene-model');
const {SceneEngine,SceneStore}=require('../lib/scenes');
const R=require('../lib/scene-runtime');
const {evaluate}=require('../lib/scene-condition');
const I=require('../homebridge-ui/public/i18n');require('../homebridge-ui/public/scenes-i18n');
const now=Date.parse('2026-12-01T12:00:00Z');
const source={area:'devices',deviceId:'pro',sensorId:'motion-zb',component:'bthomesensor:202',metric:'LightLevel'};
function fixture(){
 const host={id:'pro',name:'Pro 4PM',host:'192.0.2.37',shellyDeviceId:'aabbccddeeff',bthome:[{id:'motion-zb',name:'Hall motion',deviceComponent:'bthomedevice:200',sensorType:'blu-motion-zb',staleAfter:120}]};
 const actuator={id:'lamp',name:'Lamp',channels:[{component:'switch:0',type:'switch'}]};
 const config={devices:[host,actuator],shading:{timeZone:'Europe/Berlin',devices:[]}};
 const reading={component:'bthomesensor:202',type:'lightLevel',metric:'LightLevel',unit:'',values:{LightLevel:0},observedAt:now};
 const group={id:'motion-zb',deviceComponent:'bthomedevice:200',fault:false,readings:[reading]};
 const record={target:JSON.stringify(['pro',host.host,host.shellyDeviceId]),online:true,checkedAt:now,bthome:[group]};
 const data={devicesMaxAge:30000,devices:[record],shading:[]};
 const platform={config,devices:{statusStore:{maxAge:30000,devices:new Map([['pro',record]])}}};
 const condition={kind:'status',sourceDevice:{area:'devices',deviceId:'pro',sensorId:'motion-zb'},source,operator:'eq',value:0};
 const scene={id:'dark',name:'Dark hall',mode:'on',condition,cooldownSeconds:5,actions:[{area:'devices',deviceId:'lamp',component:'switch:0',property:'On',value:true}]};
 return {host,config,data,reading,group,record,platform,condition,scene};
}

test('LightLevel sources are discrete states and directly selectable without lux or output targets',()=>{
 const f=fixture(),sources=M.sources(f.config,f.data),level=sources.find(s=>s.metric==='LightLevel');
 assert.deepEqual(M.lightLevels,['Dunkel','Dämmerung','Hell']);assert.equal(level.type,'enum');assert.equal(level.component,'bthomesensor:202');
 assert.equal(level.sensorId,'motion-zb');assert.match(level.label,/Helligkeitsstufe/);assert.doesNotMatch(level.label,/lux|%/);
 assert.ok(M.sensorChoices(f.config,f.data).some(s=>s.sensorId==='motion-zb'));
 assert.equal(sources.some(s=>s.metric==='CurrentAmbientLightLevel'),false);
 assert.equal(M.targets(f.config).some(t=>t.property==='LightLevel'),false);
 f.reading.values={};f.reading.fault=true;
 assert.ok(M.sources(f.config,f.data).some(s=>s.metric==='LightLevel'),'offline state retains configured type/metric choice');
});

test('LightLevel feedback preserves zero, is never coerced and obeys current BTHome freshness',()=>{
 const f=fixture();
 for(const value of [0,1,2]){f.reading.values.LightLevel=value;assert.deepEqual(M.sourceReading(f.config,f.data,source,now),{value,observedAt:now});}
 for(const value of [-1,3,100,0.5,'0','1',false,true,null,undefined,NaN,Infinity]){f.reading.values.LightLevel=value;assert.equal(M.sourceReading(f.config,f.data,source,now),null);assert.equal(M.observation(f.condition,()=>({value,observedAt:now}),now),null);assert.equal(M.compare(value,{...f.condition,operator:'ne',value:1}),false);}
 f.reading.values.LightLevel=0;
 for(const change of [()=>f.reading.fault=true,()=>f.group.fault=true,()=>f.record.online=false,()=>f.reading.observedAt=now-120001,()=>f.reading.observedAt=now+5001,()=>f.record.checkedAt=now-30001]){
  change();assert.equal(M.sourceReading(f.config,f.data,source,now),null);f.reading.fault=false;f.group.fault=false;f.record.online=true;f.reading.observedAt=now;f.record.checkedAt=now;
 }
});

test('saved LightLevel Scene conditions permit only enum equality without hysteresis',()=>{
 const f=fixture();
 for(const value of [0,1,2])for(const operator of ['eq','ne'])assert.doesNotThrow(()=>M.validate([{...f.scene,condition:{...f.condition,value,operator}}],f.config));
 for(const condition of [{operator:'gt'},{operator:'gte'},{operator:'lt'},{value:-1},{value:3},{value:0.5},{value:'1'},{value:true},{hysteresis:1},{source:{...source,sensorId:'missing'}},{source:{...source,component:'switch:0'}}])assert.throws(()=>M.validate([{...f.scene,condition:{...f.condition,...condition}}],f.config));
 const arbitraryOutput={...f.scene,actions:[{...f.scene.actions[0],property:'LightLevel',value:2}]};assert.throws(()=>M.validate([arbitraryOutput],f.config),/Ziel/);
 assert.equal(M.compare(1,{...f.condition,operator:'ne',value:0}),true);
});

test('Scene runtime reacts to valid Dark zero but not missing, fractional, string or stale light feedback',async()=>{
 const f=fixture(),calls=[];let clock=now;
 const engine=new SceneEngine({config:{...f.config,scenes:[f.scene]},store:new SceneStore(),observe:(ref,at)=>R.observe(f.platform,ref,at),execute:async action=>calls.push(action),log:{info(){},warn(){},error:assert.fail},now:()=>clock});
 engine.running=true;f.reading.values.LightLevel=2;await engine.tick();assert.equal(calls.length,0);
 f.reading.values.LightLevel=0;await engine.tick();assert.equal(calls.length,1);
 clock+=6000;f.record.checkedAt=clock;f.reading.observedAt=clock;
 for(const value of [undefined,0.5,'0',3]){f.reading.values.LightLevel=value;await engine.tick();f.reading.values.LightLevel=0;await engine.tick();assert.equal(calls.length,1,'bad feedback must reset edge baseline');}
 f.reading.values.LightLevel=2;await engine.tick();f.reading.observedAt=clock-120001;f.reading.values.LightLevel=0;await engine.tick();assert.equal(calls.length,1);
 f.reading.observedAt=clock;await engine.tick();assert.equal(calls.length,1,'stale recovery is a new baseline');
 f.reading.values.LightLevel=2;await engine.tick();f.reading.values.LightLevel=0;await engine.tick();assert.equal(calls.length,2);engine.stop();
});

test('AND/OR light-level condition hold resets on invalid data and requires a fresh confirmation',()=>{
 const f=fixture(),leaf={...f.condition,holdSeconds:2},tree={kind:'group',operator:'and',children:[leaf]},nodes={};let reading={value:0,observedAt:now};
 const run=at=>evaluate(tree,nodes,at,()=>reading,{weekday:2,time:'13:00'});
 assert.equal(run(now).value,false);assert.equal(run(now+2000).value,false);
 reading={value:0.5,observedAt:now+2000};assert.equal(run(now+2000).value,null);
 reading={value:0,observedAt:now+2000};assert.equal(run(now+2000).value,false);
 reading={value:0,observedAt:now+4000};assert.equal(run(now+4000).value,true);
 assert.equal(evaluate({kind:'group',operator:'or',children:[{...f.condition,value:2},{...f.condition,value:0}]},{},now,()=>({value:0,observedAt:now}),{weekday:2,time:'13:00'}).value,true);
});

test('light-level state, summary and validation keys translate in all Scene languages',()=>{
 for(const language of ['de','en','fr','es'])for(const label of ['Helligkeitsstufe',...M.lightLevels])assert.ok(I.translate(label,language,{},'scenes'));
 assert.equal(I.translate('Dämmerung','en',{},'scenes'),'Twilight');assert.equal(I.translate('Dunkel','fr',{},'scenes'),'Sombre');assert.equal(I.translate('Hell','es',{},'scenes'),'Claro');
});
