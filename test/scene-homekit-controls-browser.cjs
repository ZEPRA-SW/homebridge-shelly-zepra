'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const I=require('../homebridge-ui/public/i18n');require('../homebridge-ui/public/scenes-i18n');
const pub=path.join(__dirname,'../homebridge-ui/public');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHANNEL==='bundled'?{}:{channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'})});let checks=0;
 const check=(actual,message)=>{assert.ok(actual,message);checks++;};
 try{for(const language of ['de','en','fr','es'])for(const theme of ['dark','light'])for(const width of [390,1100]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<button id="scene-view-virtual" type="button">Virtual controls fixture</button><section id="scenes-panel"><p id="scene-error"></p><p id="scene-empty"></p><button id="scene-add"></button><button id="scene-refresh"></button><div id="scene-list"></div></section>');
  await require('./mount-ui.cjs')(page);await page.locator('#zepra-app').evaluate((node,theme)=>node.dataset.zepraTheme=theme,theme);await page.addStyleTag({content:fs.readFileSync(path.join(pub,'style.css'),'utf8')});
  for(const file of ['i18n.js','common-i18n.js','scenes-i18n.js','scene-model.js','scenes-ui.js'])await page.addScriptTag({content:fs.readFileSync(path.join(pub,file),'utf8')});
  await page.evaluate(async language=>{
   const action={area:'devices',deviceId:'lamp',component:'light:0',property:'On',value:true,delaySeconds:0};
   const scenes=[{id:'scene-without-control',name:'Existing automatic Scene',mode:'on',condition:{kind:'group',operator:'and',children:[{kind:'time',time:'08:00',days:[1,2,3,4,5]}]},actions:[structuredClone(action)]}];
   for(const type of ['button','switch','cover','dimmer'])scenes.push({id:'stable-'+type,name:'Scene '+type,mode:'on',condition:{kind:'manual'},homekitControl:{type,...type==='switch'?{}:{name:'User name: Aus '+type},extra:{opaque:'must stay',number:0}},actions:[['cover','dimmer'].includes(type)?{...action,property:'Brightness',value:37,valueSource:'control'}:structuredClone(action)]});
   window.testConfig={language,devices:[{id:'lamp',name:'Lamp fixture',channels:[{component:'light:0',type:'light',name:'Main light',enabled:true}]}],shading:{timeZone:'Europe/Berlin',devices:[]},scenes};
   window.original=structuredClone(testConfig);window.requests=[];window.navCalls=0;document.getElementById('scene-view-virtual').addEventListener('click',()=>navCalls++);
   window.testUi=ZepraSceneUi.mount({config:testConfig,request:async name=>{requests.push(name);return{devices:[],shading:[],states:{}};},changed:valid=>{window.currentValid=valid;}});await testUi.refresh();document.querySelectorAll('details').forEach(node=>node.open=true);
  },language);
  const t=(key,params={},lang=language)=>I.translate(key,lang,params,'scenes'),card=type=>page.locator('.scene-card').filter({has:page.locator('.scene-identity strong',{hasText:'Scene '+type})});
  const unfold=()=>page.locator('details').evaluateAll(nodes=>nodes.forEach(node=>node.open=true));
  check(await page.locator('.scene-homekit select,.scene-homekit input').count()===0,'no legacy control selector or name editor');
  check(await page.getByRole('combobox',{name:t('Bedienelement in Apple Home'),exact:true}).count()===0,'no path to create legacy type');
  check(await page.getByRole('textbox',{name:t('Name in Apple Home'),exact:true}).count()===0,'no path to edit legacy name');
  check(await page.evaluate(()=>testUi.validate()),'all four existing runtime types remain valid');
  const labels={button:'Taster',switch:'Schalter',cover:'Beschattungsregler (experimentell)',dimmer:'Dimmer (experimentell)'};
  for(const type of Object.keys(labels)){
   const item=card(type);check(await item.locator('.scene-legacy-type').textContent()===t('Bisheriger Typ: {type}',{type:t(labels[type])}),'existing type is read-only '+type);
   const expectedName=type==='switch'?'Scene switch':'User name: Aus '+type;check(await item.locator('.scene-legacy-name').textContent()===t('Bisheriger Name: {name}',{name:expectedName}),'existing custom/fallback name stays verbatim '+type);
   check(await item.getByRole('button',{name:t('Bisheriges Bedienelement entfernen'),exact:true}).count()===1,'explicit removal is available '+type);
  }
  for(const type of ['cover','dimmer'])check(await card(type).getByRole('combobox',{name:t('Wertquelle'),exact:true}).locator('option[value="control"]').evaluate(node=>!node.disabled),'legacy slider still permits its control value '+type);
  assert.deepEqual(await page.evaluate(()=>testConfig),await page.evaluate(()=>original),'mount and refresh must not change existing objects or IDs');checks++;
  const otherLanguage=language==='es'?'en':'es';await page.evaluate(async lang=>{testConfig.language=lang;testUi.relabel();await testUi.refresh();document.querySelectorAll('details').forEach(node=>node.open=true);},otherLanguage);
  for(const type of Object.keys(labels)){const expectedName=type==='switch'?'Scene switch':'User name: Aus '+type;check(await card(type).locator('.scene-legacy-name').textContent()===t('Bisheriger Name: {name}',{name:expectedName},otherLanguage),'relabel never translates custom names '+type);}
  assert.deepEqual(await page.evaluate(()=>testConfig.scenes),await page.evaluate(()=>original.scenes),'relabel and repeated refresh retain every legacy field and ID');checks++;
  await page.evaluate(lang=>{testConfig.language=lang;testUi.relabel();document.querySelectorAll('details').forEach(node=>node.open=true);},language);
  await page.locator('#scene-add').click();await unfold();const added=page.locator('.scene-card').last();
  check(await page.evaluate(()=>!Object.hasOwn(testConfig.scenes.at(-1),'homekitControl')),'new Scene has no legacy control');check(await added.locator('.scene-homekit select,.scene-homekit input').count()===0,'new Scene offers no legacy creation fields');
  check((await added.locator('.scene-homekit').textContent()).includes(t('Neue Bedienelemente werden ausschließlich unter „Virtuelle Schalter“ angelegt und dort dieser Scene zugeordnet.')),'new Scene explains the single creation location');
  check(await added.getByRole('button',{name:t('Bisheriges Bedienelement entfernen'),exact:true}).count()===0,'new Scene has no old control to remove');
  const beforeNavigation=await page.evaluate(()=>structuredClone(testConfig));await added.getByRole('button',{name:t('Virtuelle Schalter öffnen'),exact:true}).click();check(await page.evaluate(()=>navCalls)===1,'navigation uses existing virtual subview button');assert.deepEqual(await page.evaluate(()=>testConfig),beforeNavigation,'navigation does not create, copy or migrate controls');checks++;
  const buttonBefore=await page.evaluate(()=>structuredClone(testConfig.scenes.find(s=>s.id==='stable-button')));await card('button').getByRole('button',{name:t('Bisheriges Bedienelement entfernen'),exact:true}).click();await unfold();
  const removed=await page.evaluate(()=>testConfig.scenes.find(s=>s.id==='stable-button'));const expected={...buttonBefore};delete expected.homekitControl;assert.deepEqual(removed,expected,'explicit removal deletes only homekitControl');checks++;
  check(!await page.evaluate(()=>testUi.validate())&&!await page.evaluate(()=>currentValid),'manual Scene without another binding blocks save');
  check((await card('button').locator('.scene-start').textContent()).includes(t('Diese Scene unter „Virtuelle Schalter“ einer Betätigung zuordnen. Ohne Zuordnung oder bisheriges Bedienelement ist die manuelle Auslösung nicht verfügbar.')),'manual help points to virtual controls');
  await card('dimmer').getByRole('button',{name:t('Bisheriges Bedienelement entfernen'),exact:true}).click();await unfold();
  check(await page.evaluate(()=>{const scene=testConfig.scenes.find(s=>s.id==='stable-dimmer');return scene.id==='stable-dimmer'&&scene.condition.kind==='manual'&&scene.actions[0].valueSource==='control'&&scene.actions[0].value===37;}),'removal does not silently repair manual root or slider binding');
  check((await card('dimmer').textContent()).includes(t('Unter „Virtuelle Schalter“ eine Prozentfunktion zuordnen und „Prozentwert an die Scene übergeben“ aktivieren oder auf einen festen Wert wechseln.')),'missing slider help points to virtual controls');
  check(await page.evaluate(()=>!Object.hasOwn(testConfig,'virtualControls')),'no automatic migration or duplicate virtual accessory');
  check(await page.locator('#zepra-app').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'layout fits '+language+' '+theme+' '+width);check(await page.evaluate(()=>requests.every(name=>name==='/scene-data')),'editor only reads cached status');assert.deepEqual(errors,[]);checks++;await page.close();
 }
 console.log(JSON.stringify({sceneHomekitBrowserChecks:checks,languages:['de','en','fr','es'],themes:['dark','light'],widths:[390,1100]}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
