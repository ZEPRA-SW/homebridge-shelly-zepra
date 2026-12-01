'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const I=require('../homebridge-ui/public/i18n');require('../homebridge-ui/public/scenes-i18n');
const pub=path.join(__dirname,'../homebridge-ui/public');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL==='bundled'?{}:{channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'})});let checks=0;
 const check=(value,label)=>{assert.ok(value,label);checks++;};
 try{for(const language of ['de','en','fr','es']){
  const page=await browser.newPage({viewport:{width:1120,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<section id="scenes-panel"><p id="scene-error"></p><p id="scene-empty"></p><button id="scene-add"></button><button id="scene-refresh"></button><div id="scene-list"></div></section>');
  await require('./mount-ui.cjs')(page);await page.addStyleTag({content:fs.readFileSync(path.join(pub,'style.css'),'utf8')});
  for(const file of ['i18n.js','common-i18n.js','scenes-i18n.js','devices/models.js','scene-model.js','scenes-ui.js'])await page.addScriptTag({content:fs.readFileSync(path.join(pub,file),'utf8')});
  await page.evaluate(async language=>{
   const host={id:'pro',name:'Pro 4PM',host:'192.0.2.37',shellyDeviceId:'aabbccddeeff',bthome:[{id:'motion-zb',name:'Hall motion',deviceComponent:'bthomedevice:200',sensorType:'blu-motion-zb',staleAfter:120}]};
   window.levelConfig={language,devices:[host,{id:'lamp',name:'Lamp',channels:[{component:'switch:0',type:'switch'}]}],shading:{timeZone:'Europe/Berlin',devices:[]},scenes:[{id:'light',name:'Light level Scene',mode:'off',condition:{kind:'group',operator:'and',children:[{kind:'status',operator:'eq',value:true}]},actions:[{area:'devices',deviceId:'lamp',component:'switch:0',property:'On',value:true}]}]};
   const now=Date.now();window.levelData={devicesMaxAge:30000,devices:[{target:JSON.stringify(['pro',host.host,host.shellyDeviceId]),online:true,checkedAt:now,bthome:[{id:'motion-zb',deviceComponent:'bthomedevice:200',fault:false,readings:[{component:'bthomesensor:202',type:'lightLevel',metric:'LightLevel',unit:'',values:{LightLevel:1},observedAt:now}]}]}],shading:[],states:{}};
   window.levelRequests=[];window.levelUi=ZepraSceneUi.mount({config:levelConfig,request:async name=>{levelRequests.push(name);return structuredClone(levelData);},changed:valid=>{window.validLevel=valid;}});await levelUi.refresh();document.querySelectorAll('details').forEach(d=>d.open=true);window.initialActions=JSON.stringify(levelConfig.scenes[0].actions);
  },language);
  const t=text=>I.translate(text,language,{},'scenes'),card=page.locator('.scene-card');
  const source=card.getByRole('combobox',{name:t('Quelle – Gerät oder Sensor'),exact:true});
  await source.selectOption(JSON.stringify(['devices','pro','motion-zb','']));
  check(await source.locator('option:checked').textContent().then(s=>s.includes('Hall motion')&&s.includes('motion-zb')),'sensor name and ID '+language);
  await card.getByRole('combobox',{name:t('Messwert / Sensor'),exact:true}).selectOption(JSON.stringify(['devices','pro','motion-zb','bthomesensor:202','LightLevel']));
  check(await card.getByRole('combobox',{name:t('Bedingungsart'),exact:true}).inputValue()==='status','level is a status '+language);
  const selected=card.getByRole('combobox',{name:t('Helligkeitsstufe'),exact:true});
  assert.deepEqual(await selected.locator('option').evaluateAll(nodes=>nodes.map(n=>[n.value,n.textContent])),[['0',t('Dunkel')],['1',t('Dämmerung')],['2',t('Hell')]]);checks++;
  assert.deepEqual(await card.getByRole('combobox',{name:t('Vergleich'),exact:true}).locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['eq','ne']);checks++;
  check(await card.getByRole('spinbutton',{name:t('Hysterese'),exact:true}).count()===0,'no numeric hysteresis '+language);
  check((await card.locator('.scene-current-reading').textContent()).includes(t('Dämmerung')),'current state is localized '+language);
  check(!(await card.locator('.scene-current-reading').textContent()).match(/lux|%/),'current state has no false unit '+language);
  await card.getByRole('combobox',{name:t('Betriebsart'),exact:true}).selectOption('on');
  check(await page.evaluate(()=>levelUi.validate()),'enum Scene validates '+language);
  for(const [value,name]of [[0,'Dunkel'],[1,'Dämmerung'],[2,'Hell']]){
   await selected.selectOption(String(value));
   check(await page.evaluate(()=>levelConfig.scenes[0].condition.children[0].value)===value,'numeric enum value saved '+language);
   check((await card.locator('.scene-branch .scene-condition-node > summary').first().textContent()).includes(t(name)),'summary state localized '+language+' '+name);
  }
  await card.getByRole('combobox',{name:t('Vergleich'),exact:true}).selectOption('ne');check(await page.evaluate(()=>levelUi.validate()),'not equal permitted '+language);
  const saved=await page.evaluate(()=>structuredClone(levelConfig.scenes[0].condition.children[0]));
  await page.evaluate(async()=>{levelData.devices[0].bthome[0].readings[0].values={LightLevel:'1'};await levelUi.refresh();document.querySelectorAll('details').forEach(d=>d.open=true);});
  check((await card.locator('.scene-current-reading').textContent())===t('Keine aktuellen Daten verfügbar.'),'numeric strings stay unavailable '+language);
  assert.deepEqual(await page.evaluate(()=>levelConfig.scenes[0].condition.children[0]),saved);checks++;
  const targetOptions=await card.getByRole('combobox',{name:t('Zielgerät und Funktion'),exact:true}).textContent();check(!targetOptions.includes(t('Helligkeitsstufe')),'no level output action '+language);
  check(await page.evaluate(()=>JSON.stringify(levelConfig.scenes[0].actions)===initialActions),'actions unchanged '+language);
  check(await page.evaluate(()=>levelRequests.every(name=>name==='/scene-data')),'editor only reads '+language);
  check(errors.length===0,errors.join('; '));await page.close();
 }
 console.log(JSON.stringify({sceneLightLevelBrowserChecks:checks,languages:['de','en','fr','es']}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
