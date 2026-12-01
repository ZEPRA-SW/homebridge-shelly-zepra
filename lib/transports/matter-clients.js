'use strict';
const {Client}=require('../../engines/universal/lib/client');
const {ShellyClient}=require('../../engines/shading/lib/client');
class MatterHub{
 constructor(adapter,evidence){this.adapter=adapter;this.evidence=evidence;this.tail=Promise.resolve();}
 run(fn){const p=this.tail.then(fn);this.tail=p.catch(()=>{});return p;}
 async ready(){await this.adapter.connect();if(!this.adapter.connected||!this.adapter.node?.isConnected)throw Error('Matter device offline');}
 async info(){await this.ready();const evidence=typeof this.evidence==='function'?this.evidence():this.evidence;if(!evidence?.info)throw Error('Check the selected Shelly before Matter control');return structuredClone(evidence.info);}
 onStatus(fn){this.adapter.on('status',fn);this.adapter.on('connection',fn);return()=>{this.adapter.off('status',fn);this.adapter.off('connection',fn);};}
 async mutate(method,params,role,allowed=()=>true){
  if(role!=='manual')throw Error('Observer mode does not permit commands');await this.ready();if(!allowed())throw Error('COMMAND_CANCELLED');
  try{if(method.startsWith('Cover.'))return await this.adapter.executeCover(method,params);if(method==='Switch.Set'&&Object.keys(params).every(k=>['id','on'].includes(k)))return await this.adapter.command({component:'switch:'+params.id,on:params.on});throw Error('Matter command unsupported');}
  catch(error){this.adapter.connected=false;this.adapter.emit('connection',false);this.adapter.node.triggerReconnect?.();throw error;}
 }
}
class MatterDeviceClient extends Client{
 constructor(config,hub){super(config);this.hub=hub;this.gen=2;}
 queue(fn){return this.hub.run(fn);}
 identify(){return this.hub.info();}
 write(component,values,allowed=()=>true){return this.hub.run(()=>{const operation=Object.create(this);operation.operationAllowed=allowed;operation.queue=fn=>Promise.resolve().then(fn);return Client.prototype.write.call(operation,component,values,allowed);});}
 async snapshot(){return this.queue(async()=>({info:await this.hub.info(),gen:2,status:await this.hub.adapter.snapshot(),settings:{},components:[]}));}
 async http(){throw Error('HTTP fallback disabled for Matter');}
 rpc(method,params={}){if(method==='Shelly.GetDeviceInfo')return this.identify();return this.hub.mutate(method,params,this.config.betaMode,this.operationAllowed);}
 onStatus(fn){return this.hub.onStatus(fn);}
 stop(){}
}
class MatterCoverClient extends ShellyClient{
 constructor(config,hub){super(config);this.config=config;this.hub=hub;this.separateSlatCommands=true;}
 async readCover(id=0){return this.hub.run(async()=>{const info=await this.hub.info();this.verifyIdentity(info);if(id!==(this.config.coverId??0))throw Error('Invalid Matter cover');const status=this.hub.adapter.coverState();return {config:{slat:{enable:status.slat_pos!==undefined}},status};});}
 call(method,params={},allowed){return this.hub.run(async()=>{this.verifyIdentity(await this.hub.info());if(allowed&&!allowed())throw Error('COMMAND_CANCELLED');return this.hub.mutate(method,params,this.config.betaMode,allowed);});}
 onStatus(fn){return this.hub.onStatus(fn);}
 stop(){}
}
module.exports={MatterHub,MatterDeviceClient,MatterCoverClient};
