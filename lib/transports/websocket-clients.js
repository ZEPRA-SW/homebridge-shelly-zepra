'use strict';
const {Client}=require('../../engines/universal/lib/client');
const {ShellyClient}=require('../../engines/shading/lib/client');
const {matches}=require('../../engines/universal/lib/config');
const {EVENTS}=require('../../engines/universal/lib/virtual');
const {MUTATIONS}=require('./websocket');
const LIGHT_PARAMS = {
  'Light.Set': ['on','brightness','transition_duration'],
  'RGB.Set': ['on','brightness','transition_duration','rgb'],
  'RGBW.Set': ['on','brightness','transition_duration','rgb','white'],
  'CCT.Set': ['on','brightness','transition_duration','ct'],
};
const keysAllowed = (params, allowed) => Object.keys(params).every(key => allowed.includes(key));
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

function validateWrite(method,params,state) {
  if (method === 'Shelly.Reboot') {
    if (!keysAllowed(params,['delay_ms']) ||
        (params.delay_ms !== undefined && (!Number.isInteger(params.delay_ms) || !inRange(params.delay_ms,0,60000)))) {
      throw Error('Invalid reboot command');
    }
    return;
  }
  const {id} = params;
  if (!Number.isInteger(id) || id < 0) throw Error('Invalid channel');
  // Client.write has just verified the configured virtual component and its live access flags.
  if (method === 'Boolean.Set' || method === 'Button.Trigger') {
    const valid = method === 'Boolean.Set'
      ? keysAllowed(params,['id','value']) && typeof params.value === 'boolean'
      : keysAllowed(params,['id','event']) && EVENTS.includes(params.event);
    if (id < 200 || id > 299 || !valid) throw Error('Invalid virtual command');
    return;
  }
  const kind = method.split('.')[0].toLowerCase();
  if (!Object.hasOwn(state,kind + ':' + id)) throw Error('Channel capability unavailable');
  if (method === 'Switch.Set') {
    if (!keysAllowed(params,['id','on']) || typeof params.on !== 'boolean') throw Error('Invalid switch command');
  } else if (Object.hasOwn(LIGHT_PARAMS,method)) {
    if (!keysAllowed(params,['id',...LIGHT_PARAMS[method]]) || Object.keys(params).length === 1 ||
        (params.on !== undefined && typeof params.on !== 'boolean') ||
        (params.brightness !== undefined && !inRange(params.brightness,0,100)) ||
        (params.transition_duration !== undefined && !inRange(params.transition_duration,0,60)) ||
        (params.rgb !== undefined && (!Array.isArray(params.rgb) || params.rgb.length !== 3 || params.rgb.some(v=>!inRange(v,0,255)))) ||
        (params.white !== undefined && !inRange(params.white,0,255)) ||
        (params.ct !== undefined && (!Number.isFinite(params.ct) || params.ct <= 0))) throw Error('Invalid light command');
  } else if (method === 'Cover.GoToPosition') {
    if (!keysAllowed(params,['id','pos','slat_pos','tag']) ||
        !['pos','slat_pos'].some(key => params[key] !== undefined) ||
        ['pos','slat_pos'].some(key => params[key] !== undefined && !inRange(params[key],0,100))) throw Error('Invalid cover command');
  } else if (method === 'Thermostat.SetConfig') {
    // Client.write checks the Wall Display model and the complete thermostat config.
    if (!keysAllowed(params,['id','config']) || !params.config) throw Error('Invalid thermostat command');
  } else if (!keysAllowed(params,['id','tag'])) throw Error('Invalid cover command');
}
class WebSocketHub{
 constructor(adapter){this.adapter=adapter;this.tail=Promise.resolve();this.cache=new Map();this.listeners=new Set();this.eventsWaiting=[];adapter.on('device-event',event=>{if(this.listeners.size){for(const fn of this.listeners)fn(event);}else{this.eventsWaiting.push({at:Date.now(),event});if(this.eventsWaiting.length>32)this.eventsWaiting.shift();}});adapter.on('connection',connected=>{this.cache.clear();if(!connected)this.eventsWaiting=[];});adapter.on('status',state=>{const rev=state.sys?.cfg_rev;if(this.revision!==rev){this.cache.clear();this.revision=rev;}});}
 run(fn){const p=this.tail.then(fn);this.tail=p.catch(()=>{});return p;}
 async ready(){await this.adapter.connect();if(!this.adapter.connected||Date.now()-this.adapter.lastContactAt>90000)throw Error('WebSocket status is stale');}
 async read(method,params={}){
  await this.ready();
  if(method==='Shelly.GetDeviceInfo')return structuredClone(this.adapter.info);
  if(method==='Shelly.GetStatus')return this.adapter.snapshot();
  if(method==='Cover.GetStatus'){const status=this.adapter.state['cover:'+params.id];if(!status)throw Error('Cover channel unavailable');return structuredClone(status);}
  if(method==='Cover.GetConfig'){const settings=await this.read('Shelly.GetConfig');if(!settings['cover:'+params.id])throw Error('Cover configuration unavailable');return structuredClone(settings['cover:'+params.id]);}
  // Access controls for a writable dynamic component must be read again before a write.
  if (method === 'Shelly.GetComponents' && Array.isArray(params.keys)) return this.adapter.rpc(method,params);
  const key=JSON.stringify([method,params]),cached=this.cache.get(key);
  if(cached&&Date.now()-cached.at<60000)return structuredClone(cached.value);
  const value=await this.adapter.rpc(method,params);this.cache.set(key,{at:Date.now(),value:structuredClone(value)});return value;
 }
 async write(method,params,role,allowed=()=>true){
  if(role!=='manual'||!MUTATIONS.has(method))throw Error('Manual command not permitted');await this.ready();
  validateWrite(method,params,this.adapter.state);
  if(!allowed())throw Error('COMMAND_CANCELLED');return this.adapter.executeManual(method,params,allowed);
 }
 onStatus(fn){this.adapter.on('status',fn);this.adapter.on('connection',fn);return()=>{this.adapter.off('status',fn);this.adapter.off('connection',fn);};}
 events(fn){this.listeners.add(fn);const waiting=this.eventsWaiting;this.eventsWaiting=[];for(const item of waiting)if(Date.now()-item.at<15000)fn(item.event);return()=>this.listeners.delete(fn);}
 async components(configured=[]){
  const info=await this.read('Shelly.GetDeviceInfo'),components=[],keys=new Set();
  let total;
  for(let offset=0;offset<1000;){
    const page=await this.read('Shelly.GetComponents',{offset,include:['config','status'],dynamic_only:true});
    if(!Array.isArray(page?.components)||!Number.isInteger(page.total)||page.total<0||page.total>1000||
        (total!==undefined&&total!==page.total))throw Error('Invalid component list');
    total=page.total;
    for(const component of page.components){
      if(!component||typeof component.key!=='string'||keys.has(component.key))throw Error('Invalid component list');
      keys.add(component.key);components.push(component);
    }
    offset+=page.components.length;
    if(offset===total)break;
    if(!page.components.length||offset>total)throw Error('Incomplete components');
  }
  for(const c of components)if(this.adapter.state[c.key])c.status={...c.status,...structuredClone(this.adapter.state[c.key])};
  for(const b of configured)if(b.buttonIndices?.length){const c=components.find(c=>c.key===b.deviceComponent);if(c)try{c.knownObjects=await this.read('BTHomeDevice.GetKnownObjects',{id:Number(b.deviceComponent.split(':')[1])});}catch{c.buttonError=true;}}
  return {info,gen:2,status:structuredClone(this.adapter.state),settings:{},components};
 }
}
class WebSocketDeviceClient extends Client{
 constructor(config,hub){super(config);this.hub=hub;this.gen=2;}
 queue(fn){return this.hub.run(fn);}
 async http(){throw Error('HTTP fallback is disabled for WebSocket devices');}
 async identify(){const info=await this.hub.read('Shelly.GetDeviceInfo');if(!matches(info,this.config.shellyDeviceId))throw Error('Device identity mismatch');return info;}
 rpc(method,params={}){return MUTATIONS.has(method)?this.hub.write(method,params,this.config.betaMode,this.operationAllowed):this.hub.read(method,params);}
 write(component,values,allowed=()=>true){return this.hub.run(()=>{const operation=Object.create(this);operation.operationAllowed=allowed;operation.queue=fn=>Promise.resolve().then(fn);return Client.prototype.write.call(operation,component,values,allowed);});}
 reboot(due=()=>true) {
  return this.queue(async()=>{
    if(this.config.rebootEnabled!==true)throw Error('Automatischer Neustart nicht aktiviert.');
    if(!due())throw Error('Neustartzeit verstrichen.');
    await this.identify();
    return this.hub.write('Shelly.Reboot',{},this.config.betaMode,due);
  });
 }
 async snapshot(){
  return this.queue(async()=>{
    const info=await this.identify(),settings=await this.hub.read('Shelly.GetConfig');
    const dynamic={components:[]};
    if(this.config.bthome?.length||this.config.virtualComponents?.length){
      try { dynamic.components=(await this.hub.components(this.config.bthome)).components; }
      catch {
        if(this.config.bthome?.length)dynamic.bthomeError='BTHome-Komponenten nicht lesbar; lokale Hostfunktionen bleiben verfügbar.';
        if(this.config.virtualComponents?.length)dynamic.virtualError='Virtuelle Komponenten nicht lesbar; lokale Hostfunktionen bleiben verfügbar.';
      }
    }
    return {...dynamic,info,gen:2,status:await this.hub.read('Shelly.GetStatus'),settings};
  });
 }
 onStatus(fn){return this.hub.onStatus(fn);}
 subscribeEvents(fn){return this.hub.events(fn);}
 stop(){}
}
class WebSocketCoverClient extends ShellyClient{
 constructor(config,hub){super(config);this.config=config;this.hub=hub;}
 // Existing CoverController retains all positioning, wind, cancellation and identity checks.
 request(method,params={}){return this.hub.read(method,params);}
 call(method,params={},allowed){
  return this.hub.run(async()=>{
    const reboot=method==='Shelly.Reboot';
    if(reboot&&this.config.dailyReboot?.enabled!==true)throw Error('Automatischer Neustart nicht aktiviert.');
    if(method.startsWith('Cover.')||reboot)this.verifyIdentity(await this.hub.read('Shelly.GetDeviceInfo'));
    try {
      if(allowed&&!allowed())throw Error('COMMAND_CANCELLED');
      return await (MUTATIONS.has(method)?this.hub.write(method,params,this.config.betaMode,allowed):this.request(method,params));
    } catch (error) {
      if (!reboot || (error.code !== 'COMMAND_CANCELLED' && error.message !== 'COMMAND_CANCELLED')) throw error;
      throw Object.assign(Error('Neustart verschoben.'), {code:'REBOOT_DEFERRED'});
    }
  });
 }
 readMaintenanceStatus(){
  return this.hub.run(async()=>{
    await this.hub.adapter.connect();
    return this.hub.adapter.rpc('Shelly.GetStatus');
  });
 }
 readCover(id=0){return this.hub.run(async()=>{this.verifyIdentity(await this.hub.read('Shelly.GetDeviceInfo'));return {config:await this.hub.read('Cover.GetConfig',{id}),status:await this.hub.read('Cover.GetStatus',{id})};});}
 snapshotComponents(configured=[]){return this.hub.run(()=>this.hub.components(configured));}
 onStatus(fn){return this.hub.onStatus(fn);}
 subscribeEvents(fn){return this.hub.events(fn);}
 stop(){}
}
module.exports={WebSocketHub,WebSocketDeviceClient,WebSocketCoverClient,MUTATIONS};
