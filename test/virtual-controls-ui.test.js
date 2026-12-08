'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Ajv=require('ajv');
const V=require('../homebridge-ui/public/virtual-controls-model'),I=require('../homebridge-ui/public/i18n');require('../homebridge-ui/public/scenes-i18n');const dictionaries=require('../homebridge-ui/public/virtual-controls-i18n');
const schema=require('../config.schema.json').schema,validate=new Ajv({strict:false}).compile({type:'object',properties:{virtualControls:schema.properties.virtualControls},definitions:schema.definitions});
test('all catalogue labels, fields, states, notes and validation errors are translated in four languages',()=>{
 const keys=new Set();for(const type of V.catalogue){for(const key of [type.label,type.group,type.note])if(key)keys.add(key);for(const field of [...type.inputs,...type.feedback]){keys.add(field.label);for(const option of field.options||[])keys.add(option.label);}}
 const source=fs.readFileSync(path.join(__dirname,'../homebridge-ui/public/virtual-controls-model.js'),'utf8');for(const [,key]of source.matchAll(/throw Error\('([^']+)'\)/g))keys.add(key);
 for(const language of ['de','en','fr','es'])for(const key of keys){assert.ok(Object.hasOwn(dictionaries[language],key)||Object.hasOwn(I.catalogs.scenes[language],key),language+': '+key);const text=I.translate(key,language,{},'virtualControls');assert.ok(text.trim());assert.deepEqual([...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort(),[...key.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort());}
});
test('schema includes all catalogue types, stable named channels, TV options, valve links and typed bindings',()=>{
 const virtualControls=V.catalogue.map((type,index)=>({id:'acc-'+index,name:'Device '+index,enabled:true,controls:[V.defaultControl(type.id,'channel-'+index,'Channel '+index)]}));
 assert.equal(validate({virtualControls}),true,JSON.stringify(validate.errors));
 virtualControls[0].controls.push({...V.defaultControl('dimmer','dimmer','Light'),bindings:[{property:'Brightness',sceneId:'scene-id',passValue:true}],feedback:{}});assert.equal(validate({virtualControls}),true);
 virtualControls[0].controls[0].type='not-a-real-type';assert.equal(validate({virtualControls}),false);
});
test('schema rejects oversized accessories and invalid persisted channel or binding shapes',()=>{
 const accessory={id:'acc',name:'Fixture',controls:[{id:'one',name:'One',type:'switch',bindings:[]}]};
 assert.equal(validate({virtualControls:[accessory]}),true);
 const invalid=[{...accessory,controls:[]},{...accessory,controls:Array.from({length:17},(_,index)=>({...accessory.controls[0],id:String(index)}))},{...accessory,controls:[{...accessory.controls[0],bindings:[{property:'On',sceneId:'scene',value:'true'}]}]}];
 for(const candidate of invalid)assert.equal(validate({virtualControls:[candidate]}),false);
});
test('runtime log translation includes virtual model errors without exposing user names to translation',()=>{
 const runtime=require('../lib/i18n');
 for(const language of ['en','fr','es']){
  const key='Virtuelle Schalter: Eine Betätigung darf nicht mehrfach belegt sein.';
  assert.notEqual(runtime.translate(key,language,'scenes'),key);
  assert.notEqual(runtime.translate('Virtuelle Schalter: Anfangswert passt nicht zur Funktion.',language),'Virtuelle Schalter: Anfangswert passt nicht zur Funktion.');
 }
});
