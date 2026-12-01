'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.join(__dirname,'..'),pub = path.join(root,'homebridge-ui/public');
const schema = require('../engines/universal/config.schema.json');
const shadingSchema = require('../config.schema.json').schema.properties.shading.properties.devices.items.properties.bthome;
const I = require('../homebridge-ui/public/devices/i18n');

(async()=>{
  const browser = await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL==='bundled'?{}:{channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'})});
  let checks = 0;
  const check = (condition,label)=>{assert.ok(condition,label);checks++;};
  try {
    for (const language of ['de','en','fr','es']) {
      const page = await browser.newPage({viewport:{width:1100,height:950}}),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.setContent(fs.readFileSync(path.join(pub,'devices/index.html'),'utf8').replace(/<script[\s\S]*?<\/script>/g,''));
      await page.addStyleTag({content:fs.readFileSync(path.join(pub,'devices/style.css'),'utf8')});
      await page.evaluate(({schema,language})=>{
        const device = {id:'host',name:'Fixture host',host:'192.0.2.10',shellyDeviceId:'aabbccddeeff',modelId:'plus2pm',channels:[],bthome:[
          {id:'Keep:MotionZB',name:'Flur ZB',deviceComponent:'bthomedevice:200',sensorType:'blu-motion',staleAfter:60},
          {id:'Keep:Legacy',name:'Legacy motion',deviceComponent:'bthomedevice:201',sensorType:'blu-motion',staleAfter:60},
        ]};
        const groups = [{id:'Keep:MotionZB',deviceComponent:'bthomedevice:200',readings:[
          {component:'bthomesensor:202',name:'bthomesensor:202',type:'lightLevel',metric:'LightLevel',unit:'',values:{LightLevel:0}},
          {component:'bthomesensor:201',type:'motion',values:{MotionDetected:false}},
        ]},{id:'Keep:Legacy',deviceComponent:'bthomedevice:201',readings:[
          {component:'bthomesensor:203',type:'lux',values:{CurrentAmbientLightLevel:42}},
        ]}];
        window.testDevice = device;
        window.testGroups = groups;
        window.testEnvelope = {version:1,maxAge:60000,devices:[{target:JSON.stringify([device.id,device.host,device.shellyDeviceId]),online:true,checkedAt:Date.now(),readings:[],bthome:groups}]};
        window.homebridge = {getPluginConfig:async()=>[{platform:'ShellyUniversal',language,devices:[device]}],getPluginConfigSchema:async()=>schema,request:async()=>testEnvelope,enableSaveButton(){},disableSaveButton(){},updatePluginConfig:async blocks=>{window.testSaved=blocks;}};
      },{schema,language});
      for (const file of ['devices/i18n.js','devices/models.js','devices/status.js','devices/overview.js','devices/app.js','shading/bthome.js']) {
        await page.addScriptTag({content:fs.readFileSync(path.join(pub,file),'utf8')});
      }
      const t = text=>I.translate(text,language);
      const overviewButton = page.getByRole('button',{name:t('Statusübersicht'),exact:true});
      await overviewButton.click();
      const level = page.locator('#overview [data-component="bthomesensor:202"]');
      await level.waitFor();
      const metricLabel = level.locator('.metric-label');
      check(await metricLabel.textContent()===t('Helligkeitsstufe'),'light-level label '+language);
      check((await page.locator('#overview .bthome-group-heading').first().textContent()).includes('Flur ZB · ID: Keep:MotionZB'),'sensor ID retained '+language);
      check((await level.locator('.channel-identity strong').textContent()).includes('bthomesensor:202'),'component mapping retained '+language);
      for (const [value,label] of [[0,'Dunkel'],[1,'Dämmerung'],[2,'Hell']]) {
        await page.evaluate(value=>{testGroups[0].readings[0].values={LightLevel:value};testGroups[0].readings[0].fault=false;},value);
        await overviewButton.click();
        check(await level.locator('.metric-value').textContent()===t(label),'categorical level '+value+' '+language);
        check(await level.locator('.channel-lamp').getAttribute('data-state')==='reading','zero/levels remain readings '+language);
        check(!/\blux\b/i.test(await level.textContent()),'no invented lux '+language);
      }
      for (const invalid of [-1,3,1.5,'1',null]) {
        await page.evaluate(value=>{testGroups[0].readings[0].values={LightLevel:value};},invalid);
        await overviewButton.click();
        check(await level.locator('.metric-value').textContent()===t('Unbekannt'),'invalid level hidden '+language);
        check(await level.locator('.channel-lamp').getAttribute('data-state')==='unknown','invalid level lamp '+language);
      }
      for (const state of ['missing','stale','future','offline']) {
        await page.evaluate(state=>{
          const reading=testGroups[0].readings[0];reading.values={};reading.fault=state!=='missing';
          if(state==='stale')reading.observedAt=Date.now()-120000;
          if(state==='future')reading.observedAt=Date.now()+60000;
          testEnvelope.devices[0].online=state!=='offline';
        },state);
        await overviewButton.click();
        check(await level.locator('.metric-value').textContent()===t('Unbekannt'),'unavailable level '+state+' '+language);
      }
      await page.evaluate(()=>{testEnvelope.devices[0].online=true;testGroups[0].readings[0].fault=false;testGroups[0].readings[0].values={LightLevel:0};});
      await overviewButton.click();
      check(await page.locator('#overview [data-component="bthomesensor:201"] .metric-value').textContent()===t('Keine Bewegung'),'motion false unchanged '+language);
      check(await page.locator('#overview [data-component="bthomesensor:203"] .metric-value').textContent()==='42 lux','legacy measured lux unchanged '+language);

      await page.getByRole('button',{name:t('Geräte'),exact:true}).click();
      await page.locator('details').evaluateAll(nodes=>nodes.forEach(node=>node.open=true));
      const deviceType = page.locator('.bthome-settings').first().getByLabel(t('BTHome-Gerätetyp'),{exact:false});
      await deviceType.selectOption('blu-motion-zb');
      check(await deviceType.inputValue()==='blu-motion-zb','BLU Motion ZB selectable '+language);
      const hint='Der BLU Motion ZB meldet die Helligkeitsstufen Dunkel, Dämmerung und Hell. Es wird kein Lux-Wert übertragen.';
      check((await page.locator('.bthome-settings').first().textContent()).includes(t(hint)),'model-specific explanation '+language);
      check(await page.evaluate(()=>testDevice.bthome[0].id==='Keep:MotionZB'&&testDevice.bthome[0].deviceComponent==='bthomedevice:200'),'type selection keeps identity '+language);

      await page.evaluate(({language,definition})=>{
        const host=document.createElement('section');host.id='shade-fixture';document.body.append(host);
        const overview=document.createElement('div');overview.id='shade-status';host.append(overview);
        const editor=document.createElement('div');editor.id='shade-editor';host.append(editor);
        window.shadeSnapshot={bthomeOnline:true,bthomeCheckedAt:Date.now(),bthomeMaxAge:60000,bthome:testGroups};
        window.renderShade=()=>{overview.replaceChildren();ShadingBthome.status(overview,testDevice,shadeSnapshot,language);};
        renderShade();
        ShadingBthome.editor(editor,testDevice,definition,language,()=>{});
      },{language,definition:shadingSchema});
      const shadeLevel=page.locator('#shade-status [data-component="bthomesensor:202"]');
      check(await shadeLevel.locator('.metric-value').textContent()===t('Dunkel'),'shading zero retained '+language);
      check(await shadeLevel.locator('.metric-label').textContent()===t('Helligkeitsstufe'),'shading enum label '+language);
      check(!/\blux\b/i.test(await shadeLevel.textContent()),'shading no invented lux '+language);
      check(await page.locator('#shade-status [data-component="bthomesensor:203"] .metric-value').textContent()==='42 lux','shading legacy lux unchanged '+language);
      const shadeType=page.locator('#shade-editor .bthome-settings').first().getByLabel(t('BTHome-Gerätetyp'),{exact:true});
      check(await shadeType.inputValue()==='blu-motion-zb','shading ZB model retained '+language);
      check((await page.locator('#shade-editor .bthome-settings').first().textContent()).includes(t(hint)),'shading model explanation '+language);
      for (const value of [1,2,1.5,3]) {
        await page.evaluate(value=>{testGroups[0].readings[0].values={LightLevel:value};renderShade();},value);
        check(await shadeLevel.locator('.metric-value').textContent()===t(value===1?'Dämmerung':value===2?'Hell':'Unbekannt'),'shading enum validity '+language);
      }
      await page.evaluate(()=>{shadeSnapshot.bthomeOnline=false;renderShade();});
      check(await shadeLevel.locator('.metric-value').textContent()===t('Unbekannt'),'shading offline enum unknown '+language);
      check(errors.length===0,JSON.stringify(errors));
      await page.close();
    }
    console.log(JSON.stringify({bluMotionZbBrowserChecks:checks,languages:['de','en','fr','es']}));
  } finally {await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
