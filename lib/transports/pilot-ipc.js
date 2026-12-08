'use strict';
const net=require('node:net'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash,randomBytes,timingSafeEqual}=require('node:crypto');
const {atomicJSON,readJSON}=require('./storage');
function paths(storage){const key=createHash('sha256').update(path.resolve(storage)).digest('hex').slice(0,24);return {metadata:path.join(storage,'shelly-zepra-v2-control.json'),socket:process.platform==='win32'?[92,92,46,92].map(c=>String.fromCharCode(c)).join('')+'pipe'+String.fromCharCode(92)+'zepra-v2-'+key:path.join(os.tmpdir(),'zepra-v2-'+key+'.sock')};}
class PilotServer{
 constructor(storage,handle){this.paths=paths(storage);this.handle=handle;this.token=randomBytes(32).toString('hex');this.sockets=new Set();}
 async start(){
  if(process.platform!=='win32'){
   // Only remove a stale socket after proving no process is listening there.
   const active=await new Promise(resolve=>{const socket=net.connect(this.paths.socket);socket.once('connect',()=>{socket.destroy();resolve(true);});socket.once('error',e=>resolve(!['ENOENT','ECONNREFUSED'].includes(e.code)));});
   if(active)throw Error('Connection service already running');await fs.unlink(this.paths.socket).catch(e=>{if(e.code!=='ENOENT')throw e;});
  }
  this.server=net.createServer(socket=>{socket.setEncoding('utf8');this.sockets.add(socket);socket.on('close',()=>this.sockets.delete(socket));socket.setTimeout(180000,()=>socket.destroy());let data='',handled=false;
   socket.on('data',chunk=>{if(handled)return;data+=chunk.toString('utf8');if(data.length>32768){socket.destroy();return;}if(!data.includes('\n'))return;handled=true;
    Promise.resolve().then(async()=>{const r=JSON.parse(data.slice(0,data.indexOf('\n')));const a=Buffer.from(String(r.token??'')),b=Buffer.from(this.token);if(a.length!==b.length||!timingSafeEqual(a,b))throw Error('Unauthorized');return this.handle(r.action,r.payload);}).then(result=>socket.end(JSON.stringify({ok:true,result})+'\n'),error=>socket.end(JSON.stringify({ok:false,error:error.safeCode??'pilot_failed'})+'\n'));
   });socket.on('error',()=>{});
  });
  await new Promise((resolve,reject)=>{this.server.once('error',reject);this.server.listen(this.paths.socket,resolve);});
  if(process.platform!=='win32')await fs.chmod(this.paths.socket,0o600);
  await atomicJSON(this.paths.metadata,{token:this.token});
 }
 async close(){for(const socket of this.sockets)socket.destroy();if(this.server?.listening)await new Promise(r=>this.server.close(r));const saved=await readJSON(this.paths.metadata,{}).catch(()=>({}));if(saved.token===this.token)await fs.unlink(this.paths.metadata).catch(()=>{});}
}
async function pilotRequest(storage,action,payload={},options={}){
 const snapshot=action==='virtual-controls-snapshot',timeout=snapshot?options.timeoutMs??170000:170000,maxResponseBytes=snapshot?options.maxResponseBytes??262144:262144;if(!Number.isInteger(timeout)||timeout<1||timeout>170000||!Number.isInteger(maxResponseBytes)||maxResponseBytes<1||maxResponseBytes>2097152)throw Error('pilot_options_invalid');
 const p=paths(storage),saved=await readJSON(p.metadata,{});if(!saved.token)throw Error('connection_service_not_running');
 return new Promise((resolve,reject)=>{const socket=net.connect(p.socket);socket.setEncoding('utf8');socket.setTimeout(timeout,()=>{socket.destroy();reject(Error('pilot_timeout'));});let data='';socket.on('connect',()=>socket.write(JSON.stringify({token:saved.token,action,payload})+'\n'));socket.on('data',chunk=>{data+=chunk.toString('utf8');if(Buffer.byteLength(data,'utf8')>maxResponseBytes){socket.destroy();reject(Error('pilot_response_invalid'));}});socket.on('end',()=>{try{const result=JSON.parse(data);if(!result.ok)throw Error(result.error);resolve(result.result);}catch(e){reject(e);}});socket.on('error',()=>reject(Error('connection_service_not_running')));});
}
module.exports={PilotServer,pilotRequest,paths};
