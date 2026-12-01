'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
async function readJSON(file,fallback){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw Error('Beta storage unreadable');}}
async function atomicJSON(file,value){await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});const temp=file+'.'+process.pid+'.tmp';try{await fs.writeFile(temp,JSON.stringify(value),{mode:0o600});await fs.rename(temp,file);}catch(e){await fs.unlink(temp).catch(()=>{});throw e;}}
module.exports={readJSON,atomicJSON};
