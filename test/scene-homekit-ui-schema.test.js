'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Ajv=require('ajv');
const schema=require('../config.schema.json').schema,I=require('../homebridge-ui/public/i18n');
const dictionaries=require('../homebridge-ui/public/scenes-i18n');
const validate=new Ajv({strict:false}).compile({type:'object',properties:{scenes:schema.properties.scenes},definitions:schema.definitions});
const document=()=>({scenes:[{id:'stable-scene-id',name:'Fixture',mode:'on',homekitControl:{type:'button'},condition:{kind:'manual'},actions:[{area:'devices',deviceId:'lamp',component:'light:0',property:'Brightness',value:37}]}]});
test('Scene schema accepts each optional Home control while preserving existing control-free scenes',()=>{
 for(const type of ['button','switch','cover','dimmer']){const config=document();config.scenes[0].homekitControl={type,name:'User selected name'};assert.equal(validate(config),true,JSON.stringify(validate.errors));}
 const config=document();delete config.scenes[0].homekitControl;config.scenes[0].condition={kind:'time',time:'08:00',days:[1]};assert.equal(validate(config),true);
 for(const invalid of [{},{type:'unknown'},{type:'switch',name:''},{type:'switch',name:'a'.repeat(101)}]){const config=document();config.scenes[0].homekitControl=invalid;assert.equal(validate(config),false,JSON.stringify(invalid));}
});
test('manual trigger is a complete initial condition, never a nested or intermediate condition',()=>{
 assert.equal(validate(document()),true);
 for(const nested of [{kind:'group',operator:'and',children:[{kind:'manual'}]},{kind:'manual',source:{area:'devices',deviceId:'sensor'}}]){const config=document();config.scenes[0].condition=nested;assert.equal(validate(config),false,JSON.stringify(nested));}
 const intermediate=document();intermediate.scenes[0].actions[0].condition={kind:'manual'};assert.equal(validate(intermediate),false);
});
test('both legacy and sequential actions retain fixed values beside an optional control reference',()=>{
 const config=document();config.scenes[0].homekitControl.type='dimmer';config.scenes[0].actions[0].valueSource='control';assert.equal(validate(config),true);
 config.scenes[0].action={...config.scenes[0].actions[0]};assert.equal(validate(config),true);
 config.scenes[0].action.valueSource='arbitrary';assert.equal(validate(config),false);
 assert.equal(config.scenes[0].actions[0].value,37);
});
test('manual control semantics and nested protocol reasons are translated into all four languages',()=>{
 const labels=['Bedienelement in Apple Home','Taster','Schalter','Beschattungsregler (experimentell)','Dimmer (experimentell)','Über Apple Home auslösen','Reglerwert verwenden','Fester Wert (automatische Auslösung)','Mindestabstand zwischen automatischen Auslösungen (Sekunden)'];
 for(const language of ['de','en','fr','es']){
  for(const key of labels){assert.ok(Object.hasOwn(dictionaries[language],key));if(language!=='de')assert.notEqual(I.translate(key,language,{},'scenes'),key);}
  const reason=I.translate('Startbedingungen nicht bestätigt',language,{},'scenes');
  assert.equal(I.translate('HomeKit-Auslösung gesperrt: Startbedingungen nicht bestätigt',language,{},'scenes'),I.translate('HomeKit-Auslösung gesperrt: {reason}',language,{reason},'scenes'));
 }
});
