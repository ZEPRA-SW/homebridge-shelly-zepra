'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {PilotServer,pilotRequest}=require('../lib/transports/pilot-ipc');
test('only the read-only virtual snapshot opts into bounded larger replies and a shorter timeout',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'zepra-virtual-ipc-')),server=new PilotServer(directory,async(_action,payload)=>payload.wait?new Promise(()=>{}):{text:'ä'.repeat(150000)});await server.start();t.after(async()=>{await server.close();await fs.rm(directory,{recursive:true,force:true});});
 await assert.rejects(pilotRequest(directory,'virtual-controls-snapshot'),/pilot_response_invalid/);
 const reply=await pilotRequest(directory,'virtual-controls-snapshot',{},{timeoutMs:2000,maxResponseBytes:2097152});assert.equal(reply.text.length,150000);
 await assert.rejects(pilotRequest(directory,'controller-status',{},{timeoutMs:2000,maxResponseBytes:2097152}),/pilot_response_invalid/);
 await assert.rejects(pilotRequest(directory,'virtual-controls-snapshot',{wait:true},{timeoutMs:100,maxResponseBytes:2097152}),/pilot_timeout/);
 await assert.rejects(pilotRequest(directory,'virtual-controls-snapshot',{},{timeoutMs:2000,maxResponseBytes:2097153}),/pilot_options_invalid/);
});
