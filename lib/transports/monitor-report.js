'use strict';

const {isIP}=require('node:net');
const {physicalId}=require('./device-session');
const {validateRange}=require('./measurement-history');

const TRANSPORTS=new Set(['http','websocket','matter']);
const KINDS=['read','control','heartbeat','connect'];
const MINUTE=60000;
const safeInteger=value=>Number.isSafeInteger(value)&&value>=0;
const timestamp=value=>Number.isSafeInteger(value)&&value>0?value:null;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const reportError=()=>Object.assign(Error('monitor_report_invalid'),{safeCode:'monitor_report_invalid'});

function identity(value){try{return physicalId(value);}catch{return null;}}
function safeHost(value){
 if(typeof value!=='string'||value.length>512||value!==value.trim())return false;
 try{
  const url=new URL(value.includes('://')?value:'http://'+value);
  return ['http:','https:'].includes(url.protocol)&&!!isIP(url.hostname.replace(/^\[|\]$/g,''))&&
   !url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/';
 }catch{return false;}
}
function counters(input){
 if(!object(input)||!['requests','timeouts','errors'].every(key=>safeInteger(input[key]))||
    input.timeouts>input.requests||input.errors>input.requests-input.timeouts)return null;
 return {
  requests:input.requests,timeouts:input.timeouts,errors:input.errors,
  averageMs:input.requests&&Number.isFinite(input.averageMs)&&input.averageMs>=0?input.averageMs:null,
 };
}
function metrics(input,range,now){
 const counts=counters(input);
 if(!counts||!counts.requests)return null;
 const sinceAt=timestamp(input.sinceAt),updatedAt=timestamp(input.updatedAt);
 // A request may have started before the first selected completion minute.
 // Its completed observation must still belong to the requested [from,to) window.
 if(sinceAt===null||updatedAt===null||sinceAt>updatedAt||updatedAt<range.from||updatedAt>=range.to||updatedAt>now)return null;
 const byKind={};
 for(const kind of KINDS){
  const specific=counters(input.byKind?.[kind]);
  if(specific&&specific.requests<=counts.requests&&specific.timeouts<=counts.timeouts&&specific.errors<=counts.errors)byKind[kind]=specific;
 }
 return {...counts,sinceAt,updatedAt,byKind};
}

/**
 * Join archived measurements to the current configuration by exact hardware AND host.
 * Archived transport counters never borrow current status, capabilities or readings.
 * Several configured channels of one physical device share one measured row.
 */
function buildReport(configrecords,history,{now=Date.now(),locale='de'}={}){
 if(!Array.isArray(configrecords)||!object(history)||!Array.isArray(history.measurements))throw reportError();
 const retentionDays=history.retentionDays;
 if(!Number.isInteger(retentionDays)||retentionDays<1||retentionDays>90||history.resolutionMs!==MINUTE)throw reportError();
 const range=validateRange({from:history.from,to:history.to},now,retentionDays);
 const collator=new Intl.Collator(['de','en','fr','es'].includes(locale)?locale:'en',{numeric:true,sensitivity:'base'});
 const devices=new Map();
 for(const record of configrecords){
  const device=record?.device;
  if(!['devices','shading'].includes(record?.area)||!object(device)||device.connection==='cloud'||record.requested==='cloud'||
     typeof device.id!=='string'||!device.id.trim()||device.id.length>512||!safeHost(device.host))continue;
  const hardwareId=identity(record.hardwareId);
  if(!hardwareId||hardwareId!==identity(device.shellyDeviceId))continue;
  const key=JSON.stringify([hardwareId,device.host]);
  let entry=devices.get(key);
  if(!entry){entry={hardwareId,host:device.host,refs:[]};devices.set(key,entry);}
  if(!entry.refs.some(ref=>ref.area===record.area&&ref.id===device.id))entry.refs.push({
   area:record.area,id:device.id,name:typeof device.name==='string'&&device.name.trim()?device.name.slice(0,512):device.id,
  });
 }
 const rows=[],matched=new Set(),seen=new Set();let unmatchedMeasurements=0,invalidMeasurements=0;
 for(const sample of history.measurements){
  if(!object(sample)||!TRANSPORTS.has(sample.transport)||!safeHost(sample.host)){invalidMeasurements++;continue;}
  const hardwareId=identity(sample.hardwareId),deviceKey=JSON.stringify([hardwareId,sample.host]),device=devices.get(deviceKey);
  if(!hardwareId||!device){unmatchedMeasurements++;continue;}
  const measured=metrics(sample.metrics,range,now);
  if(!measured){invalidMeasurements++;continue;}
  const reportKey=JSON.stringify([hardwareId,sample.host,sample.transport]);
  // The range provider must aggregate each binding once. Guessing which duplicate
  // is newer or summing it here could silently count the same requests twice.
  if(seen.has(reportKey))throw reportError();seen.add(reportKey);matched.add(deviceKey);
  const refs=[...device.refs].sort((a,b)=>collator.compare(a.name,b.name)||a.area.localeCompare(b.area)||a.id.localeCompare(b.id));
  const first=refs[0],name=[...new Set(refs.map(ref=>ref.name))].join(' / ');
  rows.push({
   id:first.id,area:first.area,name,hardwareId,host:sample.host,transport:sample.transport,
   requestedTransport:sample.transport,reportKey,configurationRefs:refs,historical:true,
   metrics:measured,previousMetrics:[],status:'unknown',updatedAt:null,lastContactAt:null,
   values:{},capabilities:[],interruptions:null,diagnostic:null,
  });
 }
 rows.sort((a,b)=>collator.compare(a.name,b.name)||a.hardwareId.localeCompare(b.hardwareId)||a.host.localeCompare(b.host)||a.transport.localeCompare(b.transport));
 let availableFrom=timestamp(history.availableFrom),availableTo=timestamp(history.availableTo);
 if(availableFrom===null||availableTo===null||availableTo<availableFrom){availableFrom=null;availableTo=null;}
 const quality=history.metadata??{},readFailures=safeInteger(quality.readFailures)?quality.readFailures:0,
  corruptLines=safeInteger(quality.corruptLines)?quality.corruptLines:0,droppedSamples=safeInteger(quality.droppedSamples)?quality.droppedSamples:0;
 const observedFrom=rows.length?Math.min(...rows.map(row=>row.metrics.sinceAt)):null,
  observedTo=rows.length?Math.max(...rows.map(row=>row.metrics.updatedAt)):null;
 return {rows,metadata:{
  from:range.from,to:range.to,availableFrom,availableTo,retentionDays,resolutionMs:MINUTE,
  observedFrom,observedTo,measurementBasis:'request-completion-minute',
  hasData:rows.length>0,partialCoverage:availableFrom===null||range.from<availableFrom||range.to>availableTo,
  unmatchedMeasurements,invalidMeasurements,configuredDevices:devices.size,devicesWithoutMeasurements:devices.size-matched.size,
  readFailures,corruptLines,droppedSamples,incomplete:quality.incomplete===true||readFailures>0||corruptLines>0||droppedSamples>0||invalidMeasurements>0,
  scope:'currently-configured-local-devices',
 }};
}

module.exports={buildReport};
