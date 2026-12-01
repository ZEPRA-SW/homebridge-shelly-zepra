'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildReport}=require('../lib/transports/monitor-report');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {PilotServer,pilotRequest}=require('../lib/transports/pilot-ipc');
const MINUTE=60000,DAY=86400000,now=Date.parse('2026-12-01T12:15:30Z');
const floor=Math.floor(now/MINUTE)*MINUTE;
const mac='aabbccddeeff',other='112233445566';
function configured(id='lamp',name='Lamp',hardwareId=mac,host='192.0.2.37',area='devices'){
 return {area,hardwareId,requested:'websocket',device:{id,name,shellyDeviceId:hardwareId,host,password:'PRIVATE_PASSWORD',cloudKey:'PRIVATE_KEY'}};
}
function counts(requests=10,timeouts=1,errors=0,averageMs=123){return {requests,timeouts,errors,averageMs};}
function sample(overrides={}){
 return {hardwareId:mac,host:'192.0.2.37',transport:'websocket',metrics:{...counts(),sinceAt:floor-45*MINUTE,updatedAt:floor-MINUTE,byKind:{read:counts(6,1),heartbeat:counts(4,0)}},...overrides};
}
function history(measurements=[sample()],extra={}){return {from:floor-60*MINUTE,to:floor,availableFrom:floor-60*MINUTE,availableTo:floor,retentionDays:30,resolutionMs:MINUTE,measurements,...extra};}
const report=(records,data)=>buildReport(records,data,{now,locale:'en'});

test('historical report preserves archived protocols and metrics, never borrowing live device state or secrets',()=>{
 const records=[{...configured(),connected:true,updatedAt:now,values:{Power:99},diagnostic:'PRIVATE_DIAGNOSTIC',metrics:counts(99999,0)}],
  data=history([sample({password:'PRIVATE_ARCHIVE',values:{On:true},connected:true,rawLog:'PRIVATE_RAW',metrics:{...sample().metrics,lastError:'PRIVATE_PATH',byKind:{...sample().metrics.byKind,raw:'PRIVATE_KIND'}}})]);
 const before=JSON.stringify({records,data}),result=report(records,data),row=result.rows[0];
 assert.equal(row.name,'Lamp');assert.equal(row.transport,'websocket');assert.equal(row.requestedTransport,'websocket');
 assert.equal(row.metrics.requests,10);assert.equal(row.metrics.timeouts,1);assert.equal(row.metrics.averageMs,123);
 assert.equal(row.historical,true);assert.equal(row.status,'unknown');assert.equal(row.updatedAt,null);assert.equal(row.lastContactAt,null);
 assert.deepEqual(row.values,{});assert.deepEqual(row.previousMetrics,[]);assert.deepEqual(row.capabilities,[]);assert.equal(row.interruptions,null);
 assert.deepEqual(row.configurationRefs,[{area:'devices',id:'lamp',name:'Lamp'}]);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|password|cloudKey|rawLog|lastError/);
 assert.equal(JSON.stringify({records,data}),before,'report building is read-only');
 assert.equal(result.metadata.from,data.from);assert.equal(result.metadata.to,data.to);assert.equal(result.metadata.hasData,true);assert.equal(result.metadata.partialCoverage,false);
});

test('bindings require both hardware and exact host, with separate rows for archived transports',()=>{
 const records=[configured('now','Current name')],samples=[sample(),sample({transport:'http'}),sample({hardwareId:other}),sample({host:'192.0.2.99'})];
 const result=report(records,history(samples));assert.equal(result.rows.length,2);
 assert.deepEqual(result.rows.map(row=>row.transport),['http','websocket']);assert.equal(result.metadata.unmatchedMeasurements,2);
 assert.ok(result.rows.every(row=>row.name==='Current name'));assert.equal(result.metadata.devicesWithoutMeasurements,0);
 assert.equal(report([{...records[0],hardwareId:other}],history()).rows.length,0,'record identity cannot disagree with configured device identity');
});

test('shared hardware channels count once and retain exact configuration references and user names',()=>{
 const records=[configured('north','North blind',mac,'192.0.2.37','shading'),configured('south','South blind',mac,'192.0.2.37','shading')];
 const result=report(records,history());assert.equal(result.rows.length,1);assert.equal(result.rows[0].metrics.requests,10);
 assert.equal(result.rows[0].name,'North blind / South blind');assert.equal(result.rows[0].configurationRefs.length,2);
 assert.equal(result.metadata.configuredDevices,1);
 assert.throws(()=>report(records,history([sample(),sample()])),error=>error.safeCode==='monitor_report_invalid','duplicate measurement groups cannot be added twice or guessed');
});

test('report ordering follows user device names with numeric collation and deterministic transport ties',()=>{
 const third='ffeeddccbbaa';
 const records=[configured('10','Sensor 10'),configured('2','Sensor 2',other,'192.0.2.38'),configured('a','Alpha',third,'192.0.2.39')];
 const data=history([sample(),sample({hardwareId:other,host:'192.0.2.38'}),sample({hardwareId:third,host:'192.0.2.39'})]);
 assert.deepEqual(report(records,data).rows.map(row=>row.name),['Alpha','Sensor 2','Sensor 10']);
});

test('empty or not-yet-recorded selected windows stay empty instead of becoming successful zero counters',()=>{
 const records=[configured()],empty=report(records,history([],{availableFrom:null,availableTo:null}));
 assert.deepEqual(empty.rows,[]);assert.equal(empty.metadata.hasData,false);assert.equal(empty.metadata.partialCoverage,true);assert.equal(empty.metadata.devicesWithoutMeasurements,1);
 const beforeRecording=report(records,history([],{availableFrom:floor-30*MINUTE,availableTo:floor}));
 assert.equal(beforeRecording.metadata.partialCoverage,true);assert.equal(beforeRecording.metadata.availableFrom,floor-30*MINUTE);
 const betweenSamples=report(records,history([]));assert.equal(betweenSamples.metadata.hasData,false);assert.equal(betweenSamples.metadata.partialCoverage,false);
 assert.equal(report(records,history([sample({metrics:{...sample().metrics,...counts(0,0)}})])).rows.length,0);
});

test('range boundaries reject malformed, fractional, future, overlong and expired requests before any report rows',()=>{
 for(const change of [{from:'1796120000000'},{from:history().from+1},{from:floor,to:floor},{to:floor+2*MINUTE},{from:floor-30*DAY-MINUTE},{from:floor-30*DAY,to:floor+MINUTE},{from:NaN},{to:Infinity}]){
  assert.throws(()=>report([configured()],history([],{...change})),error=>error.safeCode==='monitor_range_invalid',JSON.stringify(change));
 }
 assert.doesNotThrow(()=>report([],history([],{from:floor-30*DAY,to:floor})));
 for(const data of [null,[],history(null),history([],{retentionDays:0}),history([],{retentionDays:91}),history([],{retentionDays:'30'}),history([],{resolutionMs:1000})])assert.throws(()=>report([],data),error=>error.safeCode==='monitor_report_invalid');
});

test('invalid metric groups cannot supply negative, coerced, future or out-of-range observations',()=>{
 const base=sample().metrics;
 const bad=[{...base,requests:'10'},{...base,requests:-1},{...base,timeouts:11},{...base,timeouts:9,errors:2},{...base,updatedAt:floor},{...base,updatedAt:history().from-1},{...base,sinceAt:base.updatedAt+1}];
 const result=report([configured()],history(bad.map(metrics=>sample({metrics}))));
 assert.deepEqual(result.rows,[]);assert.equal(result.metadata.invalidMeasurements,bad.length);assert.equal(result.metadata.incomplete,true);
 const partial=history([sample({metrics:{...base,updatedAt:floor+1000}})],{to:floor+MINUTE});assert.equal(report([configured()],partial).rows[0].metrics.updatedAt,floor+1000);
 partial.measurements[0].metrics.updatedAt=now+1000;assert.equal(report([configured()],partial).rows.length,0,'future timestamp inside the active minute remains unavailable');
});

test('unsafe hosts and unknown transports are omitted, and archive-quality metadata is allowlisted',()=>{
 const badHosts=['http://user:PRIVATE@192.0.2.37','file:///PRIVATE','192.0.2.37/PRIVATE','https://192.0.2.37?key=PRIVATE'];
 for(const host of badHosts){const result=report([configured('bad','Bad',mac,host)],history([sample({host})]));assert.equal(result.rows.length,0);assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);}
 const result=report([configured()],history([sample({transport:'cloud'})],{metadata:{readFailures:1,corruptLines:2,droppedSamples:3,incomplete:true,password:'PRIVATE',path:'PRIVATE'}}));
 assert.deepEqual(result.rows,[]);assert.equal(result.metadata.readFailures,1);assert.equal(result.metadata.corruptLines,2);assert.equal(result.metadata.droppedSamples,3);assert.equal(result.metadata.incomplete,true);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
});

test('successful report survives JSON IPC serialization with precise requested bounds and sanitized per-kind metrics',()=>{
 const result=JSON.parse(JSON.stringify(report([configured()],history())));
 assert.equal(result.metadata.from,history().from);assert.equal(result.metadata.to,history().to);
 assert.equal(result.metadata.retentionDays,30);assert.equal(result.metadata.resolutionMs,MINUTE);
 assert.equal(result.metadata.observedFrom,sample().metrics.sinceAt);assert.equal(result.metadata.observedTo,sample().metrics.updatedAt);
 assert.deepEqual(result.rows[0].metrics.byKind,{read:counts(6,1),heartbeat:counts(4,0)});
 assert.equal(result.rows[0].reportKey,JSON.stringify([mac,'192.0.2.37','websocket']));
});

test('report respects actual configurable retention without inventing older measurement coverage',()=>{
 for(const retentionDays of [1,30,45,90]){
  const result=report([configured()],history([sample()],{retentionDays,from:floor-retentionDays*DAY}));
  assert.equal(result.metadata.retentionDays,retentionDays);assert.equal(result.metadata.from,floor-retentionDays*DAY);
  assert.equal(result.metadata.availableFrom,history().availableFrom);assert.equal(result.metadata.partialCoverage,true);
 }
 assert.throws(()=>report([],history([],{retentionDays:1,from:floor-2*DAY})),error=>error.safeCode==='monitor_range_invalid');
});

test('authenticated report IPC enforces safe range failures without echoing private request or archive fields',async t=>{
 const storage=await fs.mkdtemp(path.join(os.tmpdir(),'zepra-monitor-report-'));
 const server=new PilotServer(storage,(action,payload)=>{
  assert.equal(action,'monitor-report');
  return report([configured()],history([sample()],{from:payload?.from,to:payload?.to}));
 });
 t.after(async()=>{await server.close();await fs.rm(storage,{recursive:true,force:true});});await server.start();
 const value=await pilotRequest(storage,'monitor-report',{from:history().from,to:history().to,path:'PRIVATE_REQUEST_PATH',token:'PRIVATE_REQUEST_TOKEN'});
 assert.equal(value.rows[0].metrics.requests,10);assert.doesNotMatch(JSON.stringify(value),/PRIVATE|token|password/);
 for(const payload of [{},{from:'PRIVATE_REQUEST',to:floor},{from:history().from+1,to:floor},{from:floor,to:floor+2*MINUTE}])await assert.rejects(pilotRequest(storage,'monitor-report',payload),error=>error.message==='monitor_range_invalid');
});
