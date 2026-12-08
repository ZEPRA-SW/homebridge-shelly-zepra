'use strict';
const {actions}=require('../homebridge-ui/public/scene-model');
const PLUGIN='homebridge-shelly-zepra',PLATFORM='ShellyZepra';
const types=new Set(['button','switch','cover','dimmer']);
// These are local Scene controls. Their values never stand in for actuator feedback.
class SceneControls{
 constructor({api,config,store,engine,log,debounceMs=300,buttonResetMs=200}){
  this.api=api;this.config=config;this.store=store;this.engine=engine;this.log=log;this.debounceMs=debounceMs;this.buttonResetMs=buttonResetMs;this.cached=[];this.entries=new Map();this.closed=false;
 }
 uuid(id){return this.api.hap.uuid.generate(JSON.stringify(['homebridge-shelly-zepra','scene-control',id]));}
 configureAccessory(accessory){this.cached.push(accessory);}
 state(scene){const c=this.store.states[scene.id]?.control;return {on:c?.on===true,...Number.isFinite(c?.value)&&c.value>=0&&c.value<=100?{value:c.value}:{},...Number.isFinite(c?.lastNonzeroValue)&&c.lastNonzeroValue>0&&c.lastNonzeroValue<=100?{lastNonzeroValue:c.lastNonzeroValue}:{}};}
 save(scene,patch){const s=this.store.states[scene.id]??={},before=s.control;s.control={...this.state(scene),...patch};try{this.store.save();}catch(error){s.control=before;throw error;}return before;}
 rollback(scene,before){const s=this.store.states[scene.id];if(s){s.control=before;try{this.store.save();}catch{}}}
 error(status){const h=this.api.hap;return h.HapStatusError?new h.HapStatusError(status??h.HAPStatus?.RESOURCE_BUSY??-70403):Error('Scene-Steuerung nicht verfügbar.');}
 assertOpen(){if(this.closed||!this.engine?.running)throw this.error();}
 trigger(entry,controlValue){this.assertOpen();const result=this.engine.trigger(entry.scene.id,{controlValue});if(!result.accepted)throw this.error();result.completion?.catch(error=>this.log?.warn?.('Scene: '+error.message));return result;}
 launch(){
  const active=new Set();
  for(const scene of this.config.scenes||[]){
   if(!types.has(scene.homekitControl?.type))continue;
   const uuid=this.uuid(scene.id),name=scene.homekitControl.name||scene.name,accessory=this.cached.find(a=>a.UUID===uuid)||new this.api.platformAccessory(name,uuid);
   const entry={scene,accessory,buttonActive:false,lastSent:undefined,lastSentAt:0,pending:null,timer:null,resetTimer:null};this.entries.set(scene.id,entry);active.add(uuid);
   accessory.displayName=name;accessory.context={combinedEngine:'scene-controls',sceneId:scene.id};
   const {Service:S,Characteristic:C}=this.api.hap,kind=scene.homekitControl.type,serviceType=kind==='cover'?S.WindowCovering:kind==='dimmer'?S.Lightbulb:S.Switch;
   for(const service of [...accessory.services])if(service.UUID!==S.AccessoryInformation.UUID&&service.UUID!==serviceType.UUID)accessory.removeService(service);
   const info=accessory.getService(S.AccessoryInformation);info?.setCharacteristic(C.Manufacturer,'ZEPRA').setCharacteristic(C.Model,'Virtual Scene '+kind).setCharacteristic(C.SerialNumber,uuid);
   const service=accessory.getService(serviceType)||accessory.addService(serviceType,name,'scene');entry.service=service;service.setCharacteristic(C.Name,name);
   if(kind==='cover'){
    service.getCharacteristic(C.CurrentPosition).onGet(()=>this.position(entry));
    service.getCharacteristic(C.TargetPosition).onGet(()=>this.state(scene).value??0).onSet(value=>this.slider(entry,value));
    service.getCharacteristic(C.PositionState).onGet(()=>C.PositionState.STOPPED);
    // Unknown actual position is intentional: this control can address several devices.
    try{service.updateCharacteristic(C.CurrentPosition,this.position(entry));}catch{service.updateCharacteristic(C.CurrentPosition,this.error(this.api.hap.HAPStatus?.SERVICE_COMMUNICATION_FAILURE??-70402));}
   }else{
    service.getCharacteristic(C.On).onGet(()=>kind==='button'?false:this.state(scene).on===true).onSet(value=>this.on(entry,value));
    service.updateCharacteristic(C.On,kind==='button'?false:this.state(scene).on===true);
    if(kind==='dimmer')service.getCharacteristic(C.Brightness).onGet(()=>this.state(scene).value??100).onSet(value=>this.slider(entry,value));
   }
   if(this.cached.includes(accessory))this.api.updatePlatformAccessories([accessory]);else this.api.registerPlatformAccessories(PLUGIN,PLATFORM,[accessory]);
  }
  const removed=this.cached.filter(a=>!active.has(a.UUID));if(removed.length)this.api.unregisterPlatformAccessories(PLUGIN,PLATFORM,removed);
 }
 async on(entry,value){
  this.assertOpen();if(typeof value!=='boolean')throw this.error();const {scene}=entry,kind=scene.homekitControl.type;
  if(kind==='dimmer')return this.slider(entry,value?(entry.pending?entry.pending.value:this.state(scene).lastNonzeroValue??(this.state(scene).value||100)):0);
  if(!value){if(kind==='switch')this.save(scene,{on:false});return;}
  if(kind==='button'){
   if(entry.buttonActive)return;entry.buttonActive=true;
   try{this.trigger(entry);}catch(error){entry.buttonActive=false;entry.service.updateCharacteristic(this.api.hap.Characteristic.On,false);throw error;}
   clearTimeout(entry.resetTimer);entry.resetTimer=setTimeout(()=>{entry.buttonActive=false;entry.service.updateCharacteristic(this.api.hap.Characteristic.On,false);},this.buttonResetMs);entry.resetTimer.unref?.();return;
  }
  if(this.state(scene).on===true)return;
  const before=this.save(scene,{on:true});try{this.trigger(entry);}catch(error){this.rollback(scene,before);entry.service.updateCharacteristic(this.api.hap.Characteristic.On,false);throw error;}
 }
 position(entry){
  const targets=actions(entry.scene).filter(a=>a.valueSource==='control'&&a.area==='shading'&&a.property==='position');
  const values=targets.map(a=>this.engine?.inspect(a,this.engine.now()));
  if(!targets.length||values.some(r=>!r||!Number.isFinite(r.value)||r.value<0||r.value>100)||Math.max(...values.map(r=>r.value))-Math.min(...values.map(r=>r.value))>1)throw this.error(this.api.hap.HAPStatus?.SERVICE_COMMUNICATION_FAILURE??-70402);
  return Math.round(values.reduce((sum,r)=>sum+r.value,0)/values.length);
 }
 slider(entry,value){
  this.assertOpen();if(!Number.isFinite(value)||value<0||value>100)throw this.error();
  // An admitted run owns its snapshot. Writes during it are rejected, never replayed.
  if(this.engine.inFlight.has(entry.scene.id))return Promise.reject(this.error());
  if(!entry.pending&&entry.lastSent===value&&this.engine.now()-entry.lastSentAt<this.debounceMs)return Promise.resolve();
  const pending=entry.pending??={waiters:[]};if(pending.waiters.length>=64)return Promise.reject(this.error());clearTimeout(entry.timer);entry.pending=pending;pending.value=value;
  const promise=new Promise((resolve,reject)=>pending.waiters.push({resolve,reject}));
  entry.timer=setTimeout(()=>{
   entry.timer=null;entry.pending=null;
   try{
    this.assertOpen();if(this.engine.inFlight.has(entry.scene.id))throw this.error();
    const before=this.save(entry.scene,{value:pending.value,on:pending.value>0,...pending.value>0?{lastNonzeroValue:pending.value}:{}});
    try{const sent=this.trigger(entry,pending.value),token=Symbol();entry.sentToken=token;entry.lastSent=pending.value;entry.lastSentAt=this.engine.now();sent.completion?.then(()=>{if(entry.sentToken===token&&this.store.states[entry.scene.id]?.phase==='aborted')entry.lastSent=undefined;});}catch(error){this.rollback(entry.scene,before);throw error;}
    for(const waiter of pending.waiters)waiter.resolve();
   }catch(error){for(const waiter of pending.waiters)waiter.reject(error);}
  },this.debounceMs);
  return promise;
 }
 close(){this.closed=true;for(const entry of this.entries.values()){clearTimeout(entry.timer);clearTimeout(entry.resetTimer);for(const w of entry.pending?.waiters||[])w.reject(this.error());entry.pending=null;this.engine?.cancelControl(entry.scene.id);}this.entries.clear();}
}
module.exports={SceneControls};
