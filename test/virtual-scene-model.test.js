'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../homebridge-ui/public/scene-model'),V=require('../homebridge-ui/public/virtual-controls-model');
const physical={area:'devices',deviceId:'lamp',component:'light:0',property:'Brightness',value:25};
const ref=(component,metric)=>({area:'virtual',deviceId:'panel',component,metric});
const target=(component,property,value)=>({area:'virtual',deviceId:'panel',component,property,value});
const control=(type,id)=>V.defaultControl(type,id,id);
const scene=(id='run',action=physical)=>({id,name:id,mode:'on',condition:{kind:'manual'},actions:[action]});
const fixture=()=>({devices:[{id:'lamp',name:'Lamp',channels:[{component:'light:0',type:'light'}]}],virtualControls:[{id:'panel',name:'Panel',controls:[{...control('switch','switch'),bindings:[{property:'On',value:true,sceneId:'run'}]},control('dimmer','dimmer'),control('cover','cover'),control('security','alarm'),control('thermostat','climate'),{...control('button','button'),bindings:[]}]}]});
test('virtual Scene references preserve field metadata, typed choices and logical device grouping',()=>{
 const config=fixture(),sources=M.sources(config),targets=M.targets(config);
 const alarm=sources.find(s=>s.component==='alarm'&&s.metric==='SecuritySystemCurrentState');assert.equal(alarm.type,'enum');assert.equal(alarm.options.length,5);
 const shade=targets.find(s=>s.component==='cover'&&s.property==='TargetPosition');assert.equal(shade.field.percent,true);assert.equal(shade.field.min,0);assert.equal(shade.field.max,100);
 const temperature=targets.find(s=>s.component==='climate'&&s.property==='TargetTemperature');assert.equal(temperature.type,'number');assert.notEqual(temperature.field.percent,true);
 assert.ok(sources.some(s=>s.component==='climate'&&s.metric==='CurrentTemperature'));assert.ok(M.sensorChoices(config).some(s=>s.component==='climate'));
 assert.ok(!sources.some(s=>s.component==='button'));assert.ok(!sources.some(s=>s.metric==='HoldPosition'));assert.ok(!sources.some(s=>s.metric==='RemoteKey'));
 assert.equal(M.scopeMatches({area:'virtual',deviceId:'panel',component:'climate'},ref('climate','CurrentTemperature')),true);
});
test('disabled saved bindings retain manual Scene configuration but are not active input routes',()=>{
 const config=fixture();assert.doesNotThrow(()=>M.validate([scene()],config));config.virtualControls[0].enabled=false;
 assert.doesNotThrow(()=>M.validate([scene()],config));assert.equal(M.virtualBindings(config,'run').length,1);assert.equal(V.sceneIds(config).size,0);assert.equal(M.sources(config).filter(s=>s.area==='virtual').length,0);
 assert.throws(()=>M.validate([scene()],{...config,virtualControls:[]}),/benötigt/);
});
test('virtual observations require qualified fresh samples and validate feedback without inventing target arrival',()=>{
 const config=fixture(),now=100000,data={virtualControls:[{id:'panel',controls:[{id:'switch',values:{On:true},updatedAt:1,checkedAt:now},{id:'cover',values:{TargetPosition:80},checkedAt:now},{id:'alarm',values:{SecuritySystemCurrentState:4},checkedAt:now}]}]};
 assert.deepEqual(M.sourceReading(config,data,ref('switch','On'),now),{value:true,observedAt:now});assert.equal(M.sourceReading(config,data,ref('cover','CurrentPosition'),now),null);
 assert.equal(M.sourceReading(config,data,ref('cover','TargetPosition'),now).value,80);assert.equal(M.sourceReading(config,data,ref('alarm','SecuritySystemCurrentState'),now).value,4);
 assert.equal(M.sourceReading(config,data,ref('switch','On'),now+35001),null);assert.equal(M.sourceReading(config,data,ref('switch','On'),now-5001),null);
 data.virtualControls[0].controls[0].values.On=1;assert.equal(M.sourceReading(config,data,ref('switch','On'),now),null);
 data.virtualControls[0].controls[2].values.SecuritySystemCurrentState=5;assert.equal(M.sourceReading(config,data,ref('alarm','SecuritySystemCurrentState'),now),null);
 data.virtualControls[0].controls[1].values.CurrentPosition=70;data.virtualControls[0].controls[1].observations={CurrentPosition:now-5000};assert.equal(M.sourceReading(config,data,ref('cover','CurrentPosition'),now).observedAt,now-5000);
});
test('virtual enum conditions accept exact states and reject numeric hysteresis, inequalities and wrong values',()=>{
 const config=fixture(),base={kind:'status',source:ref('alarm','SecuritySystemCurrentState'),operator:'eq',value:4};assert.doesNotThrow(()=>M.validateCondition(base,config));
 for(const change of [{operator:'gt'},{value:5},{value:true},{hysteresis:1}])assert.throws(()=>M.validateCondition({...base,...change},config));
 assert.throws(()=>M.validateCondition({...base,source:ref('button','On'),value:true},config),/Quelle/);
 assert.throws(()=>M.validateCondition({...base,source:ref('cover','HoldPosition'),value:true},config),/Quelle/);
});
test('virtual action values use native temperature, enum, boolean and percentage domains',()=>{
 const config=fixture();config.virtualControls[0].controls[0].bindings=[];config.virtualControls[0].controls.find(c=>c.id==='button').bindings=[{property:'On',value:true,sceneId:'run'}];for(const action of [target('alarm','SecuritySystemTargetState',2),target('climate','TargetTemperature',20),target('climate','CurrentTemperature',-5),target('switch','On',false),target('cover','TargetPosition',75)])assert.doesNotThrow(()=>M.validate([scene('run',action)],config));
 for(const action of [target('alarm','SecuritySystemTargetState',4),target('switch','On',1),target('climate','TargetTemperature',200),target('cover','TargetPosition',101)])assert.throws(()=>M.validate([scene('run',action)],config));
});
test('percent transfer is explicit and does not coerce temperature or angles into percentages',()=>{
 const config=fixture(),dimmer=config.virtualControls[0].controls.find(c=>c.id==='dimmer');dimmer.bindings=[{property:'Brightness',sceneId:'run',passValue:true}];
 assert.doesNotThrow(()=>M.validate([scene('run',{...target('cover','TargetPosition',25),valueSource:'control'})],config));
 assert.throws(()=>M.validate([scene('run',{...target('climate','TargetTemperature',20),valueSource:'control'})],config),/Reglerwert/);
 delete dimmer.bindings[0].passValue;assert.throws(()=>M.validate([scene('run',{...physical,valueSource:'control'})],config),/Reglerwert/);
});
test('binding, feedback and Scene edges reject feedback loops with field-level precision',()=>{
 const config=fixture();assert.throws(()=>M.validate([scene('run',target('switch','On',false))],config),/Regelschleife/);
 const shade=config.virtualControls[0].controls.find(c=>c.id==='cover');shade.feedback={CurrentPosition:{area:'devices',deviceId:'lamp',component:'light:0',metric:'Brightness'}};
 const auto={...scene(),condition:{kind:'value',source:ref('cover','CurrentPosition'),operator:'gt',value:50}};assert.throws(()=>M.validate([auto],config),/Regelschleife/);
 // Updating logical feedback after a target input is deliberately distinct from feeding that input back into itself.
 shade.feedback={};shade.bindings=[{property:'TargetPosition',sceneId:'run'}];assert.doesNotThrow(()=>M.validate([scene('run',target('cover','CurrentPosition',20))],config));
 shade.feedback={CurrentPosition:ref('switch','On')};config.virtualControls[0].controls[0].bindings=[{property:'On',sceneId:'run'}];assert.throws(()=>M.validate([scene('run',target('switch','On',false))],config),/Regelschleife/);
});
test('missing feedback sources and missing or write-only virtual condition fields are rejected',()=>{
 const config=fixture(),shade=config.virtualControls[0].controls.find(c=>c.id==='cover');shade.feedback={CurrentPosition:ref('missing','TargetPosition')};assert.throws(()=>M.validate([scene()],config),/Rückmeldungsquelle/);
 shade.feedback={};assert.throws(()=>M.validateCondition({kind:'value',source:ref('cover','bogus'),operator:'eq',value:0},config),/Quelle/);
});
test('intermediate virtual confirmation gates do not create a trigger edge back to their own action',()=>{
 const config=fixture();assert.doesNotThrow(()=>M.validate([scene('run',{...target('alarm','SecuritySystemCurrentState',0),condition:{kind:'status',source:ref('alarm','SecuritySystemCurrentState'),operator:'eq',value:1},conditionTimeoutSeconds:30})],config));
});
