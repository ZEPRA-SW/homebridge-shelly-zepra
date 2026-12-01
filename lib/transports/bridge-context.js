'use strict';
const path=require('node:path');
const VERIFIED=Symbol('Zepra dedicated child bridge');
const PLUGIN='homebridge-shelly-zepra';
// Homebridge 1/2 delete config._bridge before constructing a platform in childBridgeFork.js.
// Verify the actual fork context instead of requiring deleted user configuration or reading other plugins' config.
function forRuntime(config={},runtime=process){
 const fork=path.basename(runtime.argv?.[1]??'').toLowerCase()==='childbridgefork.js'&&runtime.connected===true&&typeof runtime.send==='function'&&runtime.title==='homebridge: '+PLUGIN;
 return {...config,[VERIFIED]:fork};
}
function isDedicated(config){return config?.[VERIFIED]!==undefined?config[VERIFIED]===true:typeof config?._bridge?.username==='string'&&config._bridge.username.length>0;}
module.exports={forRuntime,isDedicated};
