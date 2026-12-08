'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const M=require('../homebridge-ui/public/virtual-controls-model');
const PLUGIN='homebridge-shelly-zepra',PLATFORM='ShellyZepra',STORE='shelly-zepra-virtual-controls.json';
const recordKey=(a,c)=>JSON.stringify([a,c]);
class VirtualControlStore{
 constructor(directory){
  this.file=directory?path.join(directory,STORE):null;this.records=Object.create(null);
  if(this.file)try{
   const stat=fs.lstatSync(this.file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>2*1024*1024)throw Error('invalid store');
   const saved=JSON.parse(fs.readFileSync(this.file,'utf8'));if(saved?.version!==1||!saved.records||typeof saved.records!=='object'||Array.isArray(saved.records))throw Error('invalid store');
   for(const [key,value]of Object.entries(saved.records)){if(key.length>600||!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid store');this.records[key]=value;}
  }catch(error){if(error.code!=='ENOENT')throw Error('Gespeicherte virtuelle Bedienwerte sind nicht lesbar.');}
 }
 save(){
  if(!this.file)return;const directory=path.dirname(this.file),stat=fs.lstatSync(directory);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Virtueller Zustand kann nicht gespeichert werden.');
  const temp=this.file+'.'+randomUUID()+'.tmp';let owned=false;
  try{const data=JSON.stringify({version:1,records:this.records});if(Buffer.byteLength(data)>2*1024*1024)throw Error('Virtueller Zustand zu groß.');fs.writeFileSync(temp,data,{flag:'wx',mode:0o600});owned=true;fs.renameSync(temp,this.file);owned=false;}
  finally{if(owned)try{fs.unlinkSync(temp);}catch{}}
 }
}
class VirtualControls{
 constructor({api,config,directory,store,observe,engine,log=console,now=()=>Date.now(),debounceMs=300,buttonResetMs=200}){
  M.validate(config);this.api=api;this.config=config;this.store=store||new VirtualControlStore(directory);this.observe=observe||(()=>null);this.engine=engine;this.log=log;this.now=now;this.debounceMs=debounceMs;this.buttonResetMs=buttonResetMs;this.cached=[];this.entries=new Map();this.accessories=new Map();this.closed=false;
  for(const entry of M.entries(config)){const key=recordKey(entry.accessory.id,entry.control.id),saved=this.store.records[key],values={},stamps={};
   for(const field of M.fields(entry.control)){
    if(field.transient)continue;const old=saved?.values?.[field.key],initial=entry.control.initialValues?.[field.key]??field.initial;
    if(M.validValue(field,old)){values[field.key]=old;stamps[field.key]=Number.isFinite(saved?.stamps?.[field.key])?saved.stamps[field.key]:this.now();}
    else if(!field.feedback&&M.validValue(field,initial)){values[field.key]=initial;stamps[field.key]=this.now();}
   }
   if(entry.type.momentary){values.On=false;stamps.On=this.now();}
   this.entries.set(key,{...entry,key,values,stamps,revision:Number.isSafeInteger(saved?.revision)&&saved.revision>=0?saved.revision:0,writer:undefined,pending:null,timer:null,resetTimer:null,seen:new Map(),lastBurst:null});
  }
 }
 uuid(id){return this.api.hap.uuid.generate(JSON.stringify([PLUGIN,'virtual-accessory',id]));}
 configureAccessory(a){this.cached.push(a);}
 find(ref){return this.entries.get(recordKey(ref.deviceId,ref.component));}
 error(status){const h=this.api.hap;return new h.HapStatusError(status??h.HAPStatus.RESOURCE_BUSY);}
 assertOpen(){if(this.closed)throw this.error();}
 read(ref,now=this.now(),visited=new Set()){
  if(this.closed||!Number.isFinite(now))return null;const entry=this.find(ref),property=ref.metric??ref.property,field=entry&&M.getField(entry.control,property);if(!field||field.writeOnly)return null;
  const key=entry.key+':'+property;if(visited.has(key))return null;visited.add(key);
  const source=field.feedback&&entry.control.feedback?.[property];let reading;
  if(source){reading=source.area==='virtual'?this.read(source,now,visited):this.observe(source,now);if(!reading||!Number.isFinite(reading.observedAt)||reading.observedAt<=0||reading.observedAt>now+5000||!M.validValue(field,reading.value))return null;}
  else{if(!M.validValue(field,entry.values[property]))return null;reading={value:entry.values[property],observedAt:now};}
  return {...reading,revision:entry.revision,writer:entry.writer};
 }
 snapshot(){const now=this.now(),rows=[];for(const accessory of this.config.virtualControls||[]){if(accessory.enabled===false)continue;const controls=[];for(const control of accessory.controls||[]){const entry=this.entries.get(recordKey(accessory.id,control.id));if(!entry)continue;const values={},observations={};for(const field of M.fields(control)){const r=this.read({deviceId:accessory.id,component:control.id,metric:field.key},now);if(r){values[field.key]=r.value;observations[field.key]=r.observedAt;}}controls.push({id:control.id,values,observations,checkedAt:now,updatedAt:Math.max(0,...Object.values(entry.stamps).filter(Number.isFinite))||null});}rows.push({id:accessory.id,controls});}return rows;}
 persist(entries){const before=new Map();for(const entry of entries){before.set(entry.key,this.store.records[entry.key]);this.store.records[entry.key]={values:entry.values,stamps:entry.stamps,revision:entry.revision};}try{this.store.save();}catch(error){for(const [key,value]of before)if(value===undefined)delete this.store.records[key];else this.store.records[key]=value;throw error;}}
 characteristic(entry,field){const C=this.api.hap.Characteristic,service=entry.type.external&&['Mute','Volume','VolumeSelector'].includes(field.key)?entry.speaker:entry.service;const Type=C[field.key];if(!Type||!service)throw Error('HomeKit-Funktion nicht verfügbar: '+field.key);return service.getCharacteristic(Type);}
 sdkValid(characteristic,value){const p=characteristic.props;if(['bool'].includes(p.format))return typeof value==='boolean';if(['string'].includes(p.format))return typeof value==='string'&&value.length<=(p.maxLen??256);if(typeof value!=='number'||!Number.isFinite(value)||p.validValues&&!p.validValues.includes(value)||p.minValue!==undefined&&value<p.minValue||p.maxValue!==undefined&&value>p.maxValue)return false;return !p.minStep||Math.abs((value-(p.minValue??0))/p.minStep-Math.round((value-(p.minValue??0))/p.minStep))<1e-6;}
 refresh(entry){
  for(const field of M.fields(entry.control)){if(field.writeOnly)continue;const characteristic=this.characteristic(entry,field),reading=this.read({deviceId:entry.accessory.id,component:entry.control.id,metric:field.key}),value=reading?.value,marker=reading?JSON.stringify(value):'unknown';if(entry.seen.get(field.key)===marker)continue;entry.seen.set(field.key,marker);characteristic.updateValue(reading?value:this.error(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE));}
 }
 launch(){
  this.assertOpen();const published=new Set(),S=this.api.hap.Service,C=this.api.hap.Characteristic;
  for(const accessoryConfig of this.config.virtualControls||[]){const entries=[...this.entries.values()].filter(e=>e.accessory.id===accessoryConfig.id);if(!entries.length)continue;
   const uuid=this.uuid(accessoryConfig.id),external=entries.some(e=>e.type.external),cached=this.cached.find(a=>a.UUID===uuid),accessory=external?new this.api.platformAccessory(accessoryConfig.name,uuid):cached||new this.api.platformAccessory(accessoryConfig.name,uuid);
   accessory.displayName=accessoryConfig.name;accessory.context={combinedEngine:'virtual-controls',virtualAccessoryId:accessoryConfig.id};accessory.category=this.api.hap.Categories[entries[0].type.category]??this.api.hap.Categories.OTHER;
   accessory.getService(S.AccessoryInformation)?.setCharacteristic(C.Manufacturer,'ZEPRA').setCharacteristic(C.Model,'Virtual controls').setCharacteristic(C.SerialNumber,uuid);
   const retained=new Set(accessory.services.filter(s=>s.UUID===S.AccessoryInformation.UUID));
   for(const entry of entries){const Type=S[entry.type.service];if(!Type)throw Error('HomeKit-Bedienart nicht verfügbar.');const subtype='virtual:'+entry.control.id;entry.service=accessory.getServiceById(Type,subtype)||accessory.addService(Type,entry.control.name,subtype);retained.add(entry.service);entry.service.setCharacteristic(C.Name,entry.control.name);for(const linked of [...entry.service.linkedServices])entry.service.removeLinkedService(linked);
    if(entry.type.external)this.television(entry,accessory,retained);
    for(const [key,value]of Object.entries({...entry.type.fixed,...entry.control.type==='valve'?{ValveType:entry.control.options?.valveType??0}:{}})){if(C[key])entry.service.setCharacteristic(C[key],value);}
    for(const field of M.fields(entry.control)){const characteristic=this.characteristic(entry,field);if(field.kind==='number'&&field.step)characteristic.setProps({minStep:field.step});if(!this.sdkValid(characteristic,field.initial??(field.kind==='boolean'?false:field.kind==='enum'?field.options[0]?.value:field.min)))throw Error('HomeKit-Funktionsbereich passt nicht zum Katalog: '+field.key);
     if(field.writeOnly)characteristic.onGet(()=>{throw this.error(this.api.hap.HAPStatus.WRITE_ONLY_CHARACTERISTIC);});else characteristic.onGet(()=>{const reading=this.read({deviceId:entry.accessory.id,component:entry.control.id,metric:field.key});if(!reading)throw this.error(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);return reading.value;});
     if(!field.feedback&&characteristic.props.perms.includes('pw'))characteristic.onSet(value=>this.enqueue(entry,field.key,value,()=>!this.closed));
    }
    // Do not retain obsolete optional controls after configuration changes.
    const known=new Set(M.fields(entry.control).map(f=>C[f.key]?.UUID)),required=new Set(new Type().characteristics.map(c=>c.UUID));for(const characteristic of [...entry.service.characteristics])if(!known.has(characteristic.UUID)&&!Object.hasOwn(entry.type.fixed||{},Object.keys(C).find(k=>C[k]?.UUID===characteristic.UUID))&&!required.has(characteristic.UUID))entry.service.removeCharacteristic(characteristic);else if(characteristic.props.perms.includes('pw')&&!known.has(characteristic.UUID))characteristic.onSet(()=>{throw this.error(this.api.hap.HAPStatus.READ_ONLY_CHARACTERISTIC);});
    this.refresh(entry);
   }
   for(const entry of entries)for(const id of entry.control.linkedControls||[]){const linked=entries.find(e=>e.control.id===id);if(linked){entry.service.addLinkedService(linked.service);if(C.ServiceLabelIndex)linked.service.setCharacteristic(C.ServiceLabelIndex,entries.indexOf(linked)+1);}}
   for(const service of [...accessory.services])if(!retained.has(service))accessory.removeService(service);
   if(external){if(cached)this.api.unregisterPlatformAccessories(PLUGIN,PLATFORM,[cached]);this.api.publishExternalAccessories(PLUGIN,[accessory]);}else if(cached)this.api.updatePlatformAccessories([accessory]);else this.api.registerPlatformAccessories(PLUGIN,PLATFORM,[accessory]);published.add(uuid);this.accessories.set(accessoryConfig.id,accessory);
  }
  const removed=this.cached.filter(a=>!published.has(a.UUID));if(removed.length)this.api.unregisterPlatformAccessories(PLUGIN,PLATFORM,removed);
  this.timer=setInterval(()=>{if(!this.closed)for(const entry of this.entries.values())try{this.refresh(entry);}catch(error){this.log.warn?.('Virtuelle Schalter: '+error.message);}},1000);this.timer.unref?.();
 }
 television(entry,accessory,retained){
  const S=this.api.hap.Service,C=this.api.hap.Characteristic,s=entry.service; s.setCharacteristic(C.ConfiguredName,entry.control.name);s.setPrimaryService(true);
  entry.speaker=accessory.getServiceById(S.TelevisionSpeaker,'virtual-speaker:'+entry.control.id)||accessory.addService(S.TelevisionSpeaker,entry.control.name,'virtual-speaker:'+entry.control.id);retained.add(entry.speaker);s.addLinkedService(entry.speaker);entry.speaker.setCharacteristic(C.Active,1).setCharacteristic(C.VolumeControlType,3).setCharacteristic(C.Mute,false);
  for(const key of ['Mute','VolumeSelector'])entry.speaker.getCharacteristic(C[key]).onSet(()=>{throw this.error(this.api.hap.HAPStatus.READ_ONLY_CHARACTERISTIC);});
  for(const input of entry.control.options?.inputs||[{id:1,name:'Eingang 1'}]){const subtype='virtual-input:'+entry.control.id+':'+input.id,service=accessory.getServiceById(S.InputSource,subtype)||accessory.addService(S.InputSource,input.name,subtype);retained.add(service);service.setCharacteristic(C.Identifier,input.id).setCharacteristic(C.ConfiguredName,input.name).setCharacteristic(C.IsConfigured,1).setCharacteristic(C.InputSourceType,3).setCharacteristic(C.CurrentVisibilityState,0);s.addLinkedService(service);}
 }
 enqueue(entry,property,value,allowed,{writer}={}){
  this.assertOpen();const field=M.inputFields(entry.control).find(f=>f.key===property);if(!field||!M.validValue(field,value)||entry.service&&!this.sdkValid(this.characteristic(entry,field),value)||!allowed())return Promise.reject(this.error(this.api.hap.HAPStatus.INVALID_VALUE_IN_REQUEST));
  if(entry.type.momentary&&value===false)return Promise.resolve();
  if((entry.control.bindings||[]).some(binding=>M.matches(binding,property,value)&&this.engine?.inFlight.has(binding.sceneId)))return Promise.reject(this.error());
  if(entry.pending&&[...entry.pending.changes.values()].some(change=>change.writer!==writer)){if(writer!==undefined)return Promise.reject(this.error());clearTimeout(entry.timer);for(const w of entry.pending.waiters)w.reject(this.error());entry.pending=null;}
  const pending=entry.pending||{changes:new Map(),waiters:[]};if(pending.waiters.length>=64)return Promise.reject(this.error());clearTimeout(entry.timer);pending.changes.set(property,{value,allowed,writer});entry.pending=pending;
  const promise=new Promise((resolve,reject)=>pending.waiters.push({resolve,reject}));entry.timer=setTimeout(()=>{entry.timer=null;entry.pending=null;this.commit(entry,pending).then(()=>pending.waiters.forEach(w=>w.resolve()),error=>pending.waiters.forEach(w=>w.reject(error)));},this.debounceMs);return promise;
 }
 async commit(entry,pending){
  this.assertOpen();for(const change of pending.changes.values())if(!change.allowed())throw this.error();
  if(!entry.type.momentary)for(const [property,change]of [...pending.changes])if(['On','Active'].includes(property)&&entry.values[property]===change.value)pending.changes.delete(property);if(!pending.changes.size)return;
  const now=this.now(),signature=JSON.stringify([...pending.changes].map(([key,v])=>[key,v.value,v.writer??null]));if(entry.lastBurst?.signature===signature&&now-entry.lastBurst.at<this.debounceMs)return;
  const old={values:entry.values,stamps:entry.stamps,revision:entry.revision,writer:entry.writer};entry.values={...entry.values};entry.stamps={...entry.stamps};
  for(const [property,{value}]of pending.changes){entry.values[property]=value;entry.stamps[property]=now;}entry.revision++;entry.writer=[...pending.changes.values()][0].writer;
  try{this.persist([entry]);}catch(error){Object.assign(entry,old);throw error;}
  const bindings=new Map();for(const [property,{value,allowed}]of pending.changes)for(const binding of entry.control.bindings||[])if(M.matches(binding,property,value)){const previous=bindings.get(binding.sceneId);if(!previous?.binding.passValue||binding.passValue)bindings.set(binding.sceneId,{binding,property,value,allowed});}let accepted=0;
  try{if(bindings.size){const requests=[];for(const [sceneId,{binding,property,value,allowed}]of bindings){if(!allowed()||!this.engine?.running)throw this.error();requests.push({id:sceneId,origin:{accessoryId:entry.accessory.id,controlId:entry.control.id,property,value},...(binding.passValue?{controlValue:value}:{})});}const result=this.engine.triggerBatch(requests);if(!result.accepted)throw this.error();accepted=result.runs.length;for(const run of result.runs)run.completion?.then(()=>{if(this.engine.store.states[run.id]?.phase==='aborted')entry.lastBurst=null;}).catch(error=>this.log.warn?.('Virtuelle Schalter: '+error.message));}entry.lastBurst={signature,at:now};}
  catch(error){if(!accepted){Object.assign(entry,old);try{this.persist([entry]);}catch{}}throw error;}
  finally{this.refresh(entry);}
  if(entry.type.momentary){clearTimeout(entry.resetTimer);entry.resetTimer=setTimeout(()=>{if(this.closed)return;entry.values={...entry.values,On:false};entry.stamps={...entry.stamps,On:this.now()};entry.revision++;try{this.persist([entry]);this.refresh(entry);}catch(error){this.log.warn?.('Virtuelle Schalter: '+error.message);}},this.buttonResetMs);entry.resetTimer.unref?.();}
 }
 async write(action,allowed=()=>true){
  this.assertOpen();const entry=this.find(action),field=entry&&M.getField(entry.control,action.property);if(!field||!M.validValue(field,action.value)||!allowed())throw this.error(this.api.hap.HAPStatus.INVALID_VALUE_IN_REQUEST);
  if(!field.feedback)return this.enqueue(entry,action.property,action.value,allowed,{writer:action._sceneRestoreToken});
  const old={values:entry.values,stamps:entry.stamps,revision:entry.revision,writer:entry.writer};entry.values={...entry.values,[action.property]:action.value};entry.stamps={...entry.stamps,[action.property]:this.now()};entry.revision++;entry.writer=action._sceneRestoreToken;
  try{this.persist([entry]);}catch(error){Object.assign(entry,old);throw error;}this.refresh(entry);
 }
 close(){this.closed=true;clearInterval(this.timer);for(const entry of this.entries.values()){clearTimeout(entry.timer);clearTimeout(entry.resetTimer);for(const w of entry.pending?.waiters||[])w.reject(this.error());entry.pending=null;}}
}
module.exports={VirtualControls,VirtualControlStore,STORE};
