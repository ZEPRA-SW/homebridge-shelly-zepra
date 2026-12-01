'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Ajv=require('ajv');
const schema=require('../config.schema.json');
const {device}=require('../engines/universal/test/fixtures');
const {validate}=require('../engines/universal/lib/config');

test('BLU Motion ZB is offered beside the existing BLU Motion in both device-area schemas',()=>{
 const root=schema.schema.properties;
 const areas=[root.devices.items.properties,root.shading.properties.devices.items.properties,require('../engines/universal/config.schema.json').schema.properties.devices.items.properties];
 for(const area of areas){
  const type=area.bthome.items.properties.sensorType;
  const check=new Ajv({strict:false}).compile(type);
  assert.ok(check('blu-motion-zb'));
  assert.ok(check('blu-motion'));
  assert.equal(type.enumNames[type.enum.indexOf('blu-motion-zb')],'Shelly BLU Motion ZB');
  assert.equal(type.enum.length,type.enumNames.length);
 }
});

test('the new model selection passes schema and runtime validation without changing saved sensor IDs',()=>{
 const sensor={id:'Keep: Motion',name:'Motion ZB',deviceComponent:'bthomedevice:200',sensorType:'blu-motion-zb',staleAfter:86400};
 const host={...device(),bthome:[sensor]};
 const config={platform:'ShellyZepra',language:'en',devices:[host],shading:{devices:[]}};
 const copy=structuredClone(config),ajv=new Ajv({strict:false});ajv.addFormat('password',()=>true);ajv.addFormat('time',/^(?:[01]\d|2[0-3]):[0-5]\d$/);
 const check=ajv.compile(schema.schema);
 assert.ok(check(config),JSON.stringify(check.errors));
 assert.doesNotThrow(()=>validate(config));
 assert.deepEqual(config,copy);
});
