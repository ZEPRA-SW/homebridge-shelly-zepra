'use strict';
const {EventEmitter}=require('node:events');
const {randomInt}=require('node:crypto');
const {digest}=require('../../engines/universal/lib/client');
const {hostURL}=require('../../engines/universal/lib/config');
const {physicalId,overlay}=require('./device-session');
const {readTimeoutMs,WRITE_TIMEOUT_MS}=require('../local-read-timeout');
const WRITE=Symbol('manual-command');
const READS=new Set(['Shelly.GetDeviceInfo','Shelly.GetStatus','Shelly.GetConfig','Sys.GetStatus','Matter.GetStatus','Matter.GetConfig','Shelly.GetComponents','BTHomeDevice.GetKnownObjects','BTHomeDevice.GetConfig','BTHomeDevice.GetStatus','BTHomeSensor.GetKnownObjects','BTHomeSensor.GetConfig','BTHomeSensor.GetStatus']);
const MUTATIONS = new Set([
  'Switch.Set', 'Light.Set', 'RGB.Set', 'RGBW.Set', 'CCT.Set',
  'Boolean.Set', 'Button.Trigger', 'Thermostat.SetConfig',
  'Cover.GoToPosition', 'Cover.Open', 'Cover.Close', 'Cover.Stop', 'Shelly.Reboot',
]);
const timeoutError = (code, message, rpcDiagnostic) => Object.assign(new Error(message), {code,...(rpcDiagnostic?{rpcDiagnostic}:{})});
class WebSocketTransport extends EventEmitter {
 constructor(config,{Socket=globalThis.WebSocket,timeout=8000,heartbeat=30000,maxBackoff=60000}={}){
  super();this.kind='websocket';this.config=config;this.id=physicalId(config.shellyDeviceId);this.Socket=Socket;this.timeout=timeout;this.readTimeoutMs=readTimeoutMs(config);this.heartbeat=heartbeat;this.maxBackoff=maxBackoff;
  this.sequence=0;this.pending=new Map();this.state={};this.connected=false;this.closed=false;this.retry=1000;this.lastContactAt=null;this.lastStatusAt=null;this.interruptions=0;
 }
 capabilities(){return Object.keys(this.state).filter(k=>k.includes(':')).sort();}
 subscribe(status,event){this.on('status',status);this.on('device-event',event);return()=>{this.off('status',status);this.off('device-event',event);};}
 connect(){if(this.closed)return Promise.reject(Error('Transport closed'));if(this.connected)return Promise.resolve();if(this.reconnect)return Promise.reject(Error('Reconnect backoff active'));if(this.opening)return this.opening;this.opening=this.open().finally(()=>this.opening=null);return this.opening;}
 openSocket(socket) {
  return new Promise((resolve,reject)=>{
    const finish = error => {
      clearTimeout(timer);
      socket.removeEventListener('open',opened);
      socket.removeEventListener('close',closed);
      socket.removeEventListener('error',failed);
      if(error) reject(error);
      else resolve();
    };
    const opened = () => finish();
    const closed = () => finish(Error('Connection closed'));
    const failed = () => finish(Error('Connection failed'));
    const timer = setTimeout(() => finish(timeoutError('WS_CONNECT_TIMEOUT','Connection timeout',{
      operation:'WebSocket.Connect',phase:'connect',category:'timeout',timeoutMs:this.timeout,transport:'websocket',
    })),this.timeout);
    socket.addEventListener('open',opened,{once:true});
    socket.addEventListener('close',closed,{once:true});
    socket.addEventListener('error',failed,{once:true});
  });
 }
 async open(){
  const url=new URL('/rpc',hostURL(this.config.host));url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const socket=this.socket=new this.Socket(url);this.eventBuffer=[];this.snapshotSeen=false;this.ready=false;
  socket.addEventListener('message',e=>{if(this.socket!==socket)return;try{if(typeof e.data!=='string'||e.data.length>262144)throw Error('Invalid frame');this.receive(JSON.parse(e.data));}catch{this.fault(socket);}});
  socket.addEventListener('error',()=>this.fault(socket));socket.addEventListener('close',()=>this.lose(socket));
  try{
   await this.openSocket(socket);
   this.info=await this.rpc('Shelly.GetDeviceInfo');if(physicalId(this.info.mac??this.info.id)!==this.id||!Number.isInteger(this.info.gen)||this.info.gen<2)throw Error('Unsupported device identity or generation');
   const snapshot=await this.rpc('Shelly.GetStatus');if(this.closed||this.socket!==socket)throw Error('Connection cancelled');
   // The snapshot is installed synchronously when its response arrives; later frames already overlay it.
   if(!this.snapshotSeen)this.state=snapshot;
   this.ready=true;this.connected=true;this.retry=1000;this.lastStatusAt=Date.now();this.emit('status',structuredClone(this.state));this.emit('connection',true);for(const event of this.eventBuffer)this.emit('device-event',event);this.eventBuffer=[];
   this.pulse=setInterval(()=>{if(this.beating||this.socket!==socket)return;this.beating=true;this.rpc('Sys.GetStatus').catch(()=>this.fault(socket)).finally(()=>this.beating=false);},this.heartbeat);this.pulse.unref?.();
  }catch(error){this.fault(socket);throw error;}
 }
 lose(socket){if(this.socket!==socket)return;this.socket=null;if(this.connected)this.interruptions++;this.connected=false;this.ready=false;clearInterval(this.pulse);for(const p of this.pending.values()){
  clearTimeout(p.timer);p.reject(Object.assign(Error(p.readOnly?'Connection lost during RPC read':'Connection lost; acknowledgment unknown'),{
    code:'WS_CONNECTION_LOST',rpcDiagnostic:{method:p.method,operation:p.method,phase:'request',category:'network',timeoutMs:p.timeoutMs,elapsedMs:Math.max(0,Math.round(performance.now()-p.started)),transport:'websocket',...(p.readOnly?{}:{acknowledgement:'unknown'})},
  }));
 }this.pending.clear();this.emit('connection',false);this.schedule();}
 fault(socket=this.socket){if(!socket)return;this.lose(socket);try{socket.close();}catch{}}
 schedule(){if(this.closed||this.reconnect)return;this.reconnect=setTimeout(()=>{this.reconnect=null;this.connect().catch(()=>this.schedule());},Math.min(this.maxBackoff,this.retry+randomInt(0,250)));this.reconnect.unref?.();this.retry=Math.min(this.maxBackoff,this.retry*2);}
 async rpc(method,params={},permission){
  if(!READS.has(method)&&!(MUTATIONS.has(method)&&permission===WRITE))throw Error('WebSocket RPC method not permitted');
  const readOnly=READS.has(method),timeoutMs=readOnly?this.readTimeoutMs:WRITE_TIMEOUT_MS;
  for(let attempt=0;attempt<2;attempt++){
   const id=++this.sequence,frame={id,src:'hb-zepra-v2-'+this.id,method,params};if(this.challenge)frame.auth=digest(this.challenge,this.config.password,'dummy_method','dummy_uri',++this.count,randomInt(1,0x7fffffff));
   const started=performance.now();
   const response=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(timeoutError('WS_RPC_TIMEOUT',readOnly?'RPC read timeout':'RPC timeout; acknowledgment unknown',{
    method,operation:method,phase:'request',category:'timeout',timeoutMs,elapsedMs:Math.max(0,Math.round(performance.now()-started)),transport:'websocket',...(readOnly?{}:{acknowledgement:'unknown'}),
   }));},timeoutMs);this.pending.set(id,{resolve,reject,timer,method,readOnly,timeoutMs,started});try{if(!this.socket)throw Error('Disconnected');this.socket.send(JSON.stringify(frame));}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});
   if(response.error?.code===401&&attempt===0){const c=JSON.parse(response.error.message);if(physicalId(c.realm)!==this.id)throw Error('Authentication identity mismatch');this.challenge=c;this.count=0;continue;}
   if(response.error)throw Error('Shelly RPC error '+response.error.code);if(!Object.hasOwn(response,'result'))throw Error('Missing RPC result');return response.result;
  }throw Error('Authentication failed');
 }
 receive(frame){
  if(physicalId(frame.src)!==this.id)throw Error('Device identity mismatch');this.lastContactAt=Date.now();
  const pending=this.pending.get(frame.id);if(pending){if(pending.method==='Shelly.GetStatus'&&!this.ready&&frame.result){if(typeof frame.result!=='object'||Array.isArray(frame.result))throw Error('Invalid status snapshot');this.state=structuredClone(frame.result);this.snapshotSeen=true;}clearTimeout(pending.timer);this.pending.delete(frame.id);pending.resolve(frame);return;}
  if(['NotifyStatus','NotifyFullStatus'].includes(frame.method)){
   if(!frame.params||typeof frame.params!=='object'||Array.isArray(frame.params))throw Error('Invalid status');const {ts,...delta}=frame.params;
   if(!this.ready&&!this.snapshotSeen)return;
   {this.state=frame.method==='NotifyFullStatus'?delta:overlay(this.state,delta);this.lastStatusAt=Date.now();if(this.ready)this.emit('status',structuredClone(this.state));}
  }else if(frame.method==='NotifyEvent'){if(this.ready)this.emit('device-event',structuredClone(frame.params));else {if(this.eventBuffer.length>=32)throw Error('Event buffer overflow');this.eventBuffer.push(structuredClone(frame.params));}}
 }
 async snapshot(){await this.connect();return structuredClone(this.state);}
 async executeManual(method,params,allowed=()=>true){
  if(this.config.betaMode!=='manual'||!MUTATIONS.has(method))throw Error('WebSocket write not permitted');
  if(!this.connected)throw Error('Disconnected');const info=await this.rpc('Shelly.GetDeviceInfo');if(physicalId(info.mac??info.id)!==this.id)throw Error('Device identity mismatch');if(!allowed())throw Error('COMMAND_CANCELLED');
  try{return await this.rpc(method,params,WRITE);}catch(error){this.fault();throw error;}
 }
 async command({component,on}){
  if(this.config.betaMode!=='manual')throw Error('WebSocket write not permitted');
  if(!this.connected||!/^switch:\d+$/.test(component)||typeof on!=='boolean'||typeof this.state[component]?.output!=='boolean')throw Error('Unsupported or disconnected output');
  const info=await this.rpc('Shelly.GetDeviceInfo');if(physicalId(info.mac??info.id)!==this.id||info.profile==='cover')throw Error('Device identity or profile mismatch');
  try{return await this.rpc('Switch.Set',{id:Number(component.split(':')[1]),on},WRITE);}catch(error){this.fault();throw error;}
 }
 async disconnect(){this.closed=true;clearTimeout(this.reconnect);clearInterval(this.pulse);this.fault();}
}
module.exports={WebSocketTransport,MUTATIONS};
