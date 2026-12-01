'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {readJSON,atomicJSON}=require('./storage');
const {physicalId}=require('./device-session');
function safeError(code){const e=Error(code);e.safeCode=code;return e;}
function commissioningFailure(error) {
 const causes = new Set();
 for (let cause = error; cause instanceof Error && !causes.has(cause); cause = cause.cause) {
  causes.add(cause);
  const type = cause.constructor.name;
  if (type === 'PasscodeMismatchError') return safeError('matter_passcode_mismatch');
  if (['DeviceNotDiscoveredError','RetransmissionLimitReachedError','NoResponseTimeoutError'].includes(type)) {
   return safeError('matter_pairing_no_response');
  }
 }
 return safeError('matter_pairing_failed_check_fabrics');
}
let library;
async function loadMatter(directory){
 if(library&&library.directory!==directory)throw safeError('matter_storage_owner_mismatch');
 if(!library){
 const {config}=require('@matter/nodejs/config');
 // Homebridge owns process lifecycle. Never parse its argv, env or configuration as Matter settings.
 for(const key of ['loadProcessArgv','loadProcessEnv','loadConfigFile','trapProcessSignals','trapUnhandledErrors','setProcessExitCodeOnError'])config[key]=false;
 config.defaultStoragePath=directory;
 const {Environment,Logger}=require('@matter/main');Environment.default.vars.set('log.level','error');Environment.default.vars.set('log.payloads',false);Environment.default.vars.set('log.redactSecrets',true);Logger.level='error';Logger.logPayloads=false;Logger.redactSecrets=true;

 const {CommissioningController}=require('@project-chip/matter.js');
 const types=require('@matter/main/types'),clusters=require('@matter/main/clusters');
 library={directory,Environment,CommissioningController,types,clusters};
 }
 const {Environment,CommissioningController,types,clusters}=library;
 const environment=new Environment('zepra-controller',Environment.default);
 return {controller:new CommissioningController({environment:{environment,id:'controller'},autoConnect:false,autoSubscribe:true,enableOtaProvider:false,adminFabricLabel:'Shelly ZEPRA'}),types,clusters};
}
async function waitConnected(node,timeout=30000){
 if(node.isConnected&&node.initialized)return;
 await new Promise((resolve,reject)=>{const interval=setInterval(()=>{if(node.isConnected&&node.initialized){clearTimeout(timer);clearInterval(interval);resolve();}},100);const timer=setTimeout(()=>{clearInterval(interval);reject(safeError('matter_connection_timeout'));},timeout);});
}
function endpointsOf(node){const result=[],seen=new Set();function visit(endpoint){if(!endpoint||seen.has(endpoint.number))return;seen.add(endpoint.number);result.push(endpoint);for(const child of endpoint.getChildEndpoints?.()??[])visit(child);}for(const endpoint of node.getDevices())visit(endpoint);return result;}
class MatterController{
 constructor(storage,{loader=loadMatter}={}){this.directory=path.join(storage,'shelly-zepra-v2-matter-controller');this.mappingFile=path.join(this.directory,'device-map.json');this.loader=loader;this.tail=Promise.resolve();this.started=false;}
 async start(){
  if(this.closed)throw safeError('controller_closed');if(this.starting)return this.starting;if(this.started)return this.status();
  this.starting=(async()=>{
   try {
    await fs.mkdir(this.directory,{recursive:true,mode:0o700});
    this.mapping=await readJSON(this.mappingFile,{});
    this.binding=await this.loader(this.directory);
    await this.binding.controller.start();
    this.started=true;
    return this.status();
   } catch {
    this.started=false;
    await this.binding?.controller.close().catch(()=>{});
    this.binding=undefined;
    throw safeError('matter_start_failed');
   }
  })().finally(()=>this.starting=null);
  return this.starting;
 }
 status(){return {started:this.started,nodeCount:this.started?this.binding.controller.getCommissionedNodes().length:0,mappings:Object.values(this.mapping??{}).map(({hardwareId,nodeId,host,confirmedByUser})=>({hardwareId,nodeId,host,confirmedByUser}))};}
 commission(device,code,confirmed){
  const work=this.tail.then(async()=>{
   if(confirmed!==true)throw safeError('confirm_selected_device');const id=physicalId(device.shellyDeviceId);
   await this.start();if(this.mapping[id])throw safeError('matter_already_mapped');
   const digits=String(code??'').replace(/[ -]/g,'');if(!/^\d{11}(\d{10})?$/.test(digits))throw safeError('invalid_pairing_code');
   let decoded;try{decoded=this.binding.types.ManualPairingCodeCodec.decode(digits);}catch{throw safeError('invalid_pairing_code');}
   // One attempt only. No factory-reset/decommission fallback and no automatic retries.
   let nodeId;
   try{nodeId=await this.binding.controller.commissionNode({commissioning:{regulatoryCountryCode:'XX',regulatoryLocation:2},discovery:{knownAddress:{ip:new URL(device.host.includes('://')?device.host:'http://'+device.host).hostname.replace(/^\[|\]$/g,''),port:5540,type:'udp'},identifierData:{shortDiscriminator:decoded.shortDiscriminator},discoveryCapabilities:{ble:false},timeout:this.binding.types.Seconds?.(60)??60000},passcode:decoded.passcode},{connectNodeAfterCommissioning:false});}
   catch(error){throw commissioningFailure(error);}
   const node=await this.binding.controller.getNode(nodeId);node.connect();
   try{await waitConnected(node);}catch{await node.disconnect().catch(()=>{});throw safeError('matter_paired_connection_pending');}
   const basic=node.getRootClusterClient(this.binding.clusters.BasicInformationCluster);
   const vendor=basic?.getVendorNameAttributeFromCache?.();
   if(typeof vendor==='string'&&!/shelly|allterco/i.test(vendor)){await node.disconnect().catch(()=>{});throw safeError('matter_vendor_mismatch_pairing_retained');}
   const record={hardwareId:id,nodeId:String(nodeId),host:device.host,confirmedByUser:true};
   // The association is explicitly user-confirmed. Matter does not universally expose a MAC address.
   this.mapping[id]=record;try{await atomicJSON(this.mappingFile,this.mapping);}catch{delete this.mapping[id];throw safeError('matter_mapping_write_failed_pairing_retained');}
   return record;
  });this.tail=work.catch(()=>{});return work;
 }
 async nodeFor(device){await this.start();const record=this.mapping[physicalId(device.shellyDeviceId)];if(!record)throw safeError('matter_not_paired');return this.binding.controller.getNode(this.binding.types.NodeId(BigInt(record.nodeId)));}
 async close(){this.closed=true;await this.tail;await this.starting?.catch(()=>{});await this.binding?.controller.close();this.started=false;}
}
class MatterTransport extends EventEmitter{
 constructor(config,controller){super();this.kind='matter';this.config=config;this.controller=controller;this.state={};this.connected=false;this.interruptions=0;this.lastContactAt=null;this.lastStatusAt=null;this.handlers=[];}
 capabilities(){return Object.keys(this.state);}
 describeEndpoints(){return this.node?endpointsOf(this.node).map(endpoint=>({endpoint:endpoint.number,onOff:!!endpoint.getClusterClient(this.controller.binding.clusters.OnOffCluster),cover:!!endpoint.getClusterClient(this.controller.binding.clusters.WindowCoveringCluster)})).filter(e=>e.onOff||e.cover):[];}
 subscribe(status,event){this.on('status',status);this.on('device-event',event);return()=>{this.off('status',status);this.off('device-event',event);};}
 async connect(){if(this.opening)return this.opening;if(this.connected)return;this.opening=this.open().finally(()=>this.opening=null);return this.opening;}
 async open(){
  if(this.closed)throw safeError('controller_closed');if(this.node)return;
  this.node=await this.controller.nodeFor(this.config);
  const observe=(name,fn)=>{this.node.events[name].on(fn);this.handlers.push(()=>this.node.events[name].off(fn));};
  observe('attributeChanged',({path:p,value})=>{this.lastContactAt=Date.now();if(p.clusterId===258){this.readCache();return;}if(p.clusterId===6&&p.attributeName==='onOff'){let output;try{output=this.output();}catch{return;}if(p.endpointId!==output.endpoint.number)return;if(typeof value!=='boolean'){delete this.state[output.component];this.lastDiagnostic='matter_attribute_unavailable';this.emit('diagnostic',this.lastDiagnostic);this.emit('status',structuredClone(this.state));return;}this.state[output.component]={output:value};this.lastStatusAt=this.lastContactAt;this.emit('status',structuredClone(this.state));}});
  observe('stateChanged',state=>{const was=this.connected;this.connected=state===0;if(was&&!this.connected)this.interruptions++;if(this.connected){this.lastContactAt=Date.now();this.readCache();}this.emit('connection',this.connected);});
  this.node.connect({autoSubscribe:true,subscribeMinIntervalFloorSeconds:1,subscribeMaxIntervalCeilingSeconds:60});
  try{await waitConnected(this.node);if(this.closed)throw Error('Closed');this.connected=true;this.lastContactAt=Date.now();this.readCache();this.emit('connection',true);}catch(e){for(const off of this.handlers)off();this.handlers=[];await this.node.disconnect().catch(()=>{});this.node=null;throw e;}
 }
 output(){
  const endpoints=endpointsOf(this.node).filter(e=>e.getClusterClient(this.controller.binding.clusters.OnOffCluster));
  const endpoint=this.config.matterEndpoint===undefined?(endpoints.length===1?endpoints[0]:null):endpoints.find(e=>e.number===this.config.matterEndpoint);
  if(!endpoint)throw safeError('matter_endpoint_selection_required');
  return {endpoint,component:this.config.matterComponent??'switch:0',cluster:endpoint.getClusterClient(this.controller.binding.clusters.OnOffCluster)};
 }
 coverOutput(){
  const endpoints=endpointsOf(this.node).filter(e=>e.getClusterClient(this.controller.binding.clusters.WindowCoveringCluster));
  const endpoint=this.config.matterEndpoint===undefined?(endpoints.length===1?endpoints[0]:null):endpoints.find(e=>e.number===this.config.matterEndpoint);
  if(!endpoint)throw safeError('matter_cover_endpoint_required');return {endpoint,cluster:endpoint.getClusterClient(this.controller.binding.clusters.WindowCoveringCluster)};
 }
 coverState(){
  const {cluster}=this.coverOutput(),lift=cluster.getCurrentPositionLiftPercent100thsAttributeFromCache?.(),tilt=cluster.getCurrentPositionTiltPercent100thsAttributeFromCache?.(),operation=cluster.getOperationalStatusAttributeFromCache?.(),movement=operation?.lift??operation?.global,target=cluster.getTargetPositionLiftPercent100thsAttributeFromCache?.(),safety=cluster.getSafetyStatusAttributeFromCache?.();
  if(typeof lift!=='number'||lift<0||lift>10000)throw safeError('matter_lift_position_unavailable');
  if(![0,1,2].includes(movement))throw safeError('matter_cover_movement_unavailable');
  return {id:this.config.coverId??0,pos_control:true,current_pos:100-lift/100,...(typeof target==='number'&&target>=0&&target<=10000?{target_pos:100-target/100}:{}),state:movement===1?'opening':movement===2?'closing':'stopped',...(typeof tilt==='number'&&tilt>=0&&tilt<=10000?{slat_pos:100-tilt/100}:{}),errors:typeof safety==='number'?(safety?['matter_safety_status']:[]):Object.entries(safety??{}).filter(([,active])=>active===true).map(([name])=>'matter_'+name)};
 }
 readCache(){try{
  if(this.config.area==='shading')this.state['cover:'+(this.config.coverId??0)]=this.coverState();
  else {const {component,cluster}=this.output(),value=cluster.getOnOffAttributeFromCache?.();if(typeof value!=='boolean')throw safeError('matter_onoff_unavailable');this.state[component]={output:value};}this.lastDiagnostic=null;this.lastStatusAt=Date.now();this.emit('status',structuredClone(this.state));}catch(e){this.state={};this.lastDiagnostic=e.safeCode??'matter_state_unavailable';this.emit('diagnostic',this.lastDiagnostic);this.emit('status',{});}}

 async snapshot(){await this.connect();return structuredClone(this.state);}
 async executeCover(method,params){
  if(this.config.betaMode!=='manual'||!this.connected||!this.node.isConnected)throw safeError('observer_no_control');
  const {cluster}=this.coverOutput();
  if(params.id!==(this.config.coverId??0))throw safeError('unsupported_output');
  if(method==='Cover.Stop')return cluster.stopMotion();if(method==='Cover.Open')return cluster.upOrOpen();if(method==='Cover.Close')return cluster.downOrClose();
  this.coverState();
  if(method!=='Cover.GoToPosition'||Object.keys(params).some(k=>!['id','pos','slat_pos','tag'].includes(k)))throw safeError('unsupported_output');
  const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
  if(params.pos!==undefined&&params.slat_pos!==undefined)throw safeError('matter_combined_cover_command_unsupported');
  if(valid(params.pos))return cluster.goToLiftPercentage({liftPercent100thsValue:Math.round((100-params.pos)*100)});
  if(valid(params.slat_pos)&&this.coverState().slat_pos!==undefined)return cluster.goToTiltPercentage({tiltPercent100thsValue:Math.round((100-params.slat_pos)*100)});
  throw safeError('matter_cover_feature_unavailable');
 }
 async command({component,on}){
  if(this.config.betaMode!=='manual')throw safeError('observer_no_control');
  if(!this.connected||!this.node.isConnected||typeof on!=='boolean')throw safeError('matter_not_connected');
  const output=this.output();if(output.component!==component)throw safeError('unsupported_output');
  // Explicit On/Off only, never Toggle and never retry an unknown result.
  return on?output.cluster.on():output.cluster.off();
 }
 async disconnect(){this.closed=true;for(const off of this.handlers)off();this.handlers=[];this.connected=false;await this.node?.disconnect();}
}
module.exports={MatterController,MatterTransport,loadMatter,waitConnected,safeError};
