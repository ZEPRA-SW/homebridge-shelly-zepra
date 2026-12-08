'use strict';
const {loadStatus}=require('../engines/shading/lib/status-store');
const {Overview}=require('../engines/shading/lib/overview');
const {uiDocument}=require('./documents');
const {readStatus}=require('../engines/universal/lib/status');
const {monitor}=require('../lib/transports/monitor');
const {pilotRequest}=require('../lib/transports/pilot-ipc');
const {systemCheck}=require('../lib/transports/system-check');
const {EVIDENCE,CONNECTIONS}=require('../lib/transports/connections');
const {readJSON}=require('../lib/transports/storage');
const path=require('node:path');
async function start(){
 const {HomebridgePluginUiServer,RequestError}=await import(require('node:url').pathToFileURL(require.resolve('@homebridge/plugin-ui-utils')).href);
 class UiServer extends HomebridgePluginUiServer{
  constructor(){super();const overview=new Overview();
   this.onRequest('/defaults',()=>{const settings=require('./public/shared-settings'),timeZone=settings.systemTimeZone();return {timeZone,timeZones:settings.timeZones(timeZone)};});
   this.onRequest('/ui-document',async payload=>{try{return await uiDocument(payload?.area);}catch(error){throw new RequestError(error.message);}});
   this.onRequest('/scene-data',async()=>{let scenes={states:{}};try{scenes=JSON.parse(await require('node:fs/promises').readFile(require('node:path').join(this.homebridgeStoragePath,'shelly-zepra-scenes.json'),'utf8'));}catch{}let virtualControls=[];try{virtualControls=await pilotRequest(this.homebridgeStoragePath,'virtual-controls-snapshot',{},{timeoutMs:2000,maxResponseBytes:2097152});}catch{}const devices=await readStatus(this.homebridgeStoragePath);return {virtualControls,devices:devices.devices,devicesMaxAge:devices.maxAge,shading:await loadStatus(this.homebridgeStoragePath),states:scenes.states||{}};});
   this.onRequest('/status',()=>readStatus(this.homebridgeStoragePath));
   this.onRequest('/connection-monitor',payload=>monitor(this.homebridgeStoragePath,payload?.targets));
   this.onRequest('/connection-evidence',()=>readJSON(path.join(this.homebridgeStoragePath,EVIDENCE),{}));
   this.onRequest('/connection-system',async()=>{
    const result=systemCheck();
    const state=await readJSON(path.join(this.homebridgeStoragePath,CONNECTIONS),{});
    return {...result,bridgeRuntime:Date.now()-state.writtenAt<35000?state.runtime:null};
   });
   this.onRequest('/connection-control',async payload=>{
    try{return await pilotRequest(this.homebridgeStoragePath,payload?.action,payload?.payload??{});}
    catch(error){throw new RequestError(error.message);}
   });
   this.onRequest('/overview',async payload=>{try{return overview.build(payload?.config,payload?.date,await loadStatus(this.homebridgeStoragePath));}catch(error){throw new RequestError(error.message);}});
   this.ready();
  }
 }
 new UiServer();
}
start().catch(()=>{console.error('Shelly-ZEPRA-Oberfläche konnte nicht gestartet werden.');process.exitCode=1;});
