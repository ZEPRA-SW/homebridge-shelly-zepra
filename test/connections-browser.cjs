'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const models = require('../homebridge-ui/public/devices/models');
const deviceStatus = require('../homebridge-ui/public/devices/status');
const schema = require('../config.schema.json');

const dimmer = {id:'dimmer',name:'Dimmer',host:'192.0.2.1',shellyDeviceId:'112233445566'};
models.select(dimmer,'pro-dimmer2pm');
const cover = {id:'cover',name:'Raffstore',host:'192.0.2.2',shellyDeviceId:'aabbccddeeff',deviceType:'raffstore',
  dailyReboot:{enabled:true,time:'03:00'}};
const cloud = {id:cover.id,name:'Cloud',connection:'cloud',cloudDeviceId:'abcdef123456',
  cloudServer:'https://example.invalid',cloudKey:'fixture'};
const config = {platform:'ShellyZepra',language:'de',devices:[dimmer,cloud],shading:{devices:[cover]}};
const proof = {identity:cover.shellyDeviceId,hardwareId:cover.shellyDeviceId,host:cover.host,rpcWebsocket:true,
  matterComponent:true,matterEnabled:true,matterEligible:false,verifiedAt:Date.now()};
const theme = process.env.ZEPRA_TEST_THEME === 'light' ? 'light' : 'dark';
const publicDir = path.join(__dirname,'../homebridge-ui/public');
const metricStart = Date.UTC(2026,11,1,8,0,0);
const metricEnd = Date.UTC(2026,11,1,8,30,0);
const embedded = Object.fromEntries(['devices','shading'].map(area => [area,
  fs.readFileSync(path.join(publicDir,area,'index.html'),'utf8')]));
const mock = `
window.testEvidence = {};
window.testShadingState = 'unknown';
window.testDeviceState = 'unknown';
window.testMonitorEmpty = false;
window.testMonitorNoTimes = false;
window.testRetentionDays = 30;
window.testRetentionCalls = [];
window.testReportCalls = [];
window.testResetCalls = 0;
window.testCountersReset = false;
window.testInfoFailure = false;
window.testRetentionFailure = false;
window.testRetentionPending = false;
window.testReportMode = 'normal';
window.testMonitorLatency = 7646;
window.testConfig = ${JSON.stringify(config)};
window.homebridge = {
  getPluginConfig:async()=>[structuredClone(testConfig)],
  getPluginConfigSchema:async()=>(${JSON.stringify(schema)}),
  updatePluginConfig:async blocks=>{window.testConfig=structuredClone(blocks[0]);},
  userCurrentLightingMode:async()=>"${theme}",
  enableSaveButton(){},disableSaveButton(){},
  showSchemaForm(){throw Error('fallback');},
  addEventListener(_event,fn){window.testReady=fn;},
  async request(route, data){
    if(route==='/defaults')return {timeZone:'Europe/Berlin'};
    if(route==='/ui-document')return {html:${JSON.stringify(embedded).replace(/</g,'\\u003c')}[data.area]};
    if(route==='/connection-evidence')return structuredClone(testEvidence);
    if(route==='/connection-system')return {platform:'linux',architecture:'arm64',node:'24.0.0',websocketAvailable:true};
    if(route==='/status')return {maxAge:30000,devices:testDeviceState==='unknown'?[]:[
      {target:${JSON.stringify(deviceStatus.target(dimmer))},online:true,checkedAt:Date.now()-(testDeviceState==='stale'?60000:0)}
    ]};
    if(route==='/connection-monitor'){
      if(testMonitorEmpty)return [];
      return data.targets.map(device=>({
        id:device.id,name:device.name,transport:device.transport,status:device.area==='shading'?testShadingState:device.connection==='cloud'?'unknown':'offline',updatedAt:Date.now(),
        diagnostic:device.id==='dimmer'?'matter_tilt_required_for_protection':null,
        values:{'light:0':true,'light:1':false,'brightness':42},
        metrics:{requests:device.connection==='cloud'||testCountersReset?0:10,timeouts:testCountersReset?0:2,errors:testCountersReset?0:1,averageMs:testMonitorLatency,sinceAt:testMonitorNoTimes?undefined:${metricStart},updatedAt:testMonitorNoTimes?undefined:${metricEnd},byKind:{control:{requests:3,averageMs:91.5}}},
        previousMetrics:[{transport:'http',metrics:{requests:20,timeouts:6,errors:1,averageMs:120,sinceAt:${metricStart-3600000},updatedAt:${metricStart-600000}}}],
      }));
    }
    if(route==='/connection-control'){
      const archiveInfo=()=>({retentionDays:testRetentionDays,resolutionMs:60000,availableFrom:Math.floor(Date.now()/60000)*60000-Math.min(testRetentionDays,2)*86400000,availableTo:Math.floor(Date.now()/60000)*60000});
      if(data.action==='monitor-info'){
        if(testInfoFailure)throw Error('fixture archive unavailable');
        return archiveInfo();
      }
      if(data.action==='monitor-retention'){
        testRetentionCalls.push(data.payload.days);
        if(testRetentionPending)await new Promise(resolve=>{window.testRetentionComplete=resolve;});
        if(testRetentionFailure)throw Error('fixture retention unavailable');
        testRetentionDays=data.payload.days;return archiveInfo();
      }
      if(data.action==='monitor-reset'){
        testResetCalls++;testCountersReset=true;return {resetAt:Date.now()};
      }
      if(data.action==='monitor-report'){
        testReportCalls.push(structuredClone(data.payload));
        if(testReportMode==='large')throw Error('monitor_report_too_large');
        if(testReportMode==='error')throw Error('fixture archive unavailable');
        const {from,to}=data.payload,info=archiveInfo();
        const empty=testReportMode==='empty'||to<=info.availableFrom;
        const partial=testReportMode==='partial';
        return {metadata:{...info,from,to,hasData:!empty,partialCoverage:partial,incomplete:partial,corruptLines:partial?1:0,unmatchedMeasurements:partial?2:0},rows:empty?[]:[{
          id:'cover',area:'shading',name:'Raffstore',transport:'http',historical:true,status:'online',updatedAt:Date.now(),values:{CurrentTemperature:99},interruptions:4,
          metrics:{requests:3,timeouts:1,errors:1,averageMs:42,sinceAt:from+500,updatedAt:to-500},previousMetrics:[],
        }]};
      }
      if(data.action==='controller-status')return {dedicated:true};
      if(data.action==='probe'){
        const value=${JSON.stringify(proof)};
        testEvidence[value.hardwareId]=value;
        return value;
      }
      if(data.action==='commission-start'){
        if(testConfig.shading.devices[0].transport || 'betaMode' in testConfig.shading.devices[0])
          throw Error('pairing must leave the saved HTTP transport in force');
        if(data.payload.id!=='cover'||data.payload.area!=='shading'||data.payload.confirmed!==true)
          throw Error('wrong target');
        return {jobId:'fixture'};
      }
      if(data.action==='job-status'){
        const record=testEvidence['aabbccddeeff'];
        Object.assign(record,{matterPaired:true,matterLiftVerified:true,matterTiltVerified:true,matterEndpoints:[{endpoint:1,cover:true,liftVerified:true,tiltVerified:true}]});
        return {state:'complete'};
      }
    }
    return route==='/scene-data'?{devices:[],states:{}}:{devices:[],rows:[]};
  },
};`;

async function verifyMonitor(page) {
  const panel = page.locator('#connections-panel');
  const monitor = panel.getByRole('table',{name:'Verbindungsmonitor'});
  const names = () => monitor.locator('.connection-device-name').allTextContents();
  const summary = name => monitor.getByRole('row').filter({has:page.getByRole('rowheader',{name,exact:true})});
  const toggle = name => summary(name).getByRole('button',{name,exact:true});
  const details = name => summary(name).locator('xpath=following-sibling::tr[1]');
  const answers = details('Raffstore').locator('[data-metric=latency] dd');
  const exportButton = panel.getByRole('button',{name:'CSV exportieren',exact:true});
  const refresh = panel.getByRole('button',{name:'Aktualisieren',exact:true});
  await toggle('Raffstore').waitFor();
  const period = await page.evaluate(({start,end})=>{
    const formatter=new Intl.DateTimeFormat('de-DE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
    return {start:formatter.format(start),end:formatter.format(end),timeZone:formatter.resolvedOptions().timeZone};
  },{start:metricStart,end:metricEnd});
  assert.ok((await panel.textContent()).includes('Browserzeitzone '+period.timeZone));
  assert.equal(await details('Raffstore').locator('[data-metric=measurementStart] dd').textContent(),period.start);
  assert.equal(await details('Raffstore').locator('[data-metric=measurementEnd] dd').textContent(),period.end);
  assert.notEqual(await details('Raffstore').locator('[data-metric=updated] dd').textContent(),period.end,'status time does not replace the measurement end');
  assert.equal(await details('Cloud').locator('[data-metric=measurementStart] dd').textContent(),'—','zero samples have no invented start');
  assert.equal(await details('Cloud').locator('[data-metric=measurementEnd] dd').textContent(),'—','zero samples have no invented end');
  await page.evaluate(()=>{window.testMonitorNoTimes=true;});
  await refresh.click();
  await details('Raffstore').locator('[data-metric=measurementStart] dd').getByText('—',{exact:true}).waitFor({state:'attached'});
  assert.equal(await details('Raffstore').locator('[data-metric=measurementEnd] dd').textContent(),'—','missing timestamps do not use the status/export time');
  await page.evaluate(()=>{window.testMonitorNoTimes=false;});
  await refresh.click();
  await details('Raffstore').locator('[data-metric=measurementStart] dd').getByText(period.start,{exact:true}).waitFor({state:'attached'});
  assert.deepEqual(await names(),['Raffstore','Dimmer','Cloud']);
  assert.equal(await monitor.getByRole('columnheader').count(),3);
  for (const [width,dialogWidth] of [[1440,0],[1440,750],[390,0],[320,0]]) {
    await page.setViewportSize({width,height:900});
    await page.locator('.homebridge-dialog').evaluate((dialog,px) => {
      dialog.style.maxWidth = px ? px + 'px' : '';
    },dialogWidth);
    await details('Raffstore').waitFor({state:'hidden'});
    assert.equal(await monitor.getByRole('row').count(),4);
    const row = await summary('Raffstore').boundingBox();
    assert.ok(row && row.height<52,'a device fits one compact line at '+(dialogWidth||width)+' px');
    if(width===1440 && !dialogWidth && process.env.ZEPRA_TRANSPORT_PREVIEW==='1') {
      await monitor.screenshot({path:path.join(__dirname,'../.preview/connection-monitor-list-desktop-'+theme+'.png')});
    }
    if(width===320 && process.env.ZEPRA_TRANSPORT_PREVIEW==='1') {
      await monitor.screenshot({path:path.join(__dirname,'../.preview/connection-monitor-list-mobile-closed-'+theme+'.png')});
    }
    await toggle('Raffstore').press('Enter');
    assert.equal(await toggle('Raffstore').getAttribute('aria-expanded'),'true');
    assert.equal(await toggle('Raffstore').getAttribute('aria-controls'),await details('Raffstore').getAttribute('id'));
    await details('Cloud').waitFor({state:'hidden'});
    await details('Raffstore').getByText('91,5 ms (3)',{exact:true}).waitFor();
    await details('Raffstore').getByText('light:0 Ein · light:1 Aus · brightness 42',{exact:true}).waitFor();
    assert.equal((await answers.innerText()).replace(/\s+/g,' '),'7.646 ms');
    const layout = await answers.evaluate(cell => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const bounds = cell.getBoundingClientRect();
      const rects = Array.from(range.getClientRects());
      const container = cell.closest('.connection-monitor-layout');
      return {full:rects.length===1&&rects[0].left>=bounds.left&&rects[0].right<=bounds.right&&rects[0].right<=innerWidth,
        fit:container.scrollWidth<=container.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1};
    });
    assert.deepEqual(layout,{full:true,fit:true},'monitored response time fits '+(dialogWidth||width)+' px');
    await toggle('Raffstore').click();
  }
  assert.equal(await monitor.locator('thead').getByRole('button').count(),3);
  const device = monitor.getByRole('button',{name:'Gerät',exact:true});
  const transport = monitor.getByRole('button',{name:'Verbindungsweg',exact:true});
  const state = monitor.getByRole('button',{name:'Zustand',exact:true});
  assert.equal(await transport.locator('span').first().evaluate(label => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return range.getClientRects().length;
  }),1,'German transport sort label fits 320 px without breaking the word');
  async function sorted(button,order,expected) {
    assert.equal(await button.locator('..').getAttribute('aria-sort'),order);
    assert.equal(await button.locator('.connection-sort-arrow').textContent(),order==='ascending'?'↑':'↓');
    assert.equal(await monitor.locator('[aria-sort]').count(),1);
    assert.deepEqual(await names(),expected);
  }
  await device.focus();
  await device.press('Enter');
  await sorted(device,'ascending',['Cloud','Dimmer','Raffstore']);
  await device.press('Space');
  await sorted(device,'descending',['Raffstore','Dimmer','Cloud']);
  await transport.click();
  await sorted(transport,'ascending',['Cloud','Raffstore','Dimmer']);
  await toggle('Raffstore').click();
  await toggle('Dimmer').click();
  await details('Dimmer').getByText(/Sonnenautomatik oder Windschutz benötigen/).waitFor();
  await details('Raffstore').getByText(/Timeouts 6 · Fehler 1 · Ø Antwortzeit 120\s+ms/).waitFor();
  await state.click();
  await sorted(state,'ascending',['Dimmer','Cloud','Raffstore']);
  assert.equal(await toggle('Raffstore').getAttribute('aria-expanded'),'true');
  assert.equal(await toggle('Dimmer').getAttribute('aria-expanded'),'true');
  assert.equal(await toggle('Cloud').getAttribute('aria-expanded'),'false');
  await page.evaluate(() => {window.testMonitorLatency=7777;});
  await refresh.click();
  await details('Raffstore').getByText('7.777 ms',{exact:true}).waitFor();
  await sorted(state,'ascending',['Dimmer','Cloud','Raffstore']);

  await page.evaluate(() => {
    const interval = window.setInterval;
    window.setInterval = (callback,ms) => {
      if(ms===10000) {
        window.testAutoRefresh = callback;
        window.setInterval = interval;
      }
      return interval(callback,ms);
    };
  });
  const automatic = panel.getByLabel('Alle 10 Sekunden aktualisieren');
  await automatic.check();
  await toggle('Raffstore').focus();
  await page.evaluate(() => {
    window.testShadingState = 'offline';
    window.testMonitorLatency = 7646;
    window.testAutoRefresh();
  });
  await summary('Raffstore').getByRole('cell',{name:'Offline oder veraltet'}).waitFor();
  assert.equal(await toggle('Raffstore').evaluate(button => button===document.activeElement),true);
  await sorted(state,'ascending',['Raffstore','Dimmer','Cloud']);
  assert.equal(await toggle('Raffstore').getAttribute('aria-expanded'),'true');
  assert.equal(await toggle('Cloud').getAttribute('aria-expanded'),'false');
  await automatic.uncheck();
  await state.click();
  await sorted(state,'descending',['Cloud','Raffstore','Dimmer']);

  const [download] = await Promise.all([page.waitForEvent('download'),exportButton.click()]);
  const csv = fs.readFileSync(await download.path(),'utf8');
  assert.match(download.suggestedFilename(),/\.csv$/);
  assert.match(csv,/Ø Antwortzeit/);
  assert.match(csv,/7\.646\s+ms/);
  assert.ok(csv.indexOf('Cloud')<csv.indexOf('Raffstore')&&csv.indexOf('Raffstore')<csv.indexOf('Dimmer'), 'CSV preserves visible order');
  assert.match(csv,/Timeouts 6 · Fehler 1 · Ø Antwortzeit 120\s+ms/);
  const exportedRows=[],current=[];
  for(const match of csv.matchAll(/"((?:[^"]|"")*)"(;|\r\n|$)/g)) {
    current.push(match[1].replaceAll('""','"'));
    if(match[2]!==';'){exportedRows.push(current.splice(0));}
  }
  assert.deepEqual(exportedRows[0].slice(4,6),['Messbeginn','Letzter Messabschluss']);
  const coverCsv=exportedRows.find(row=>row[0]==='Raffstore'),cloudCsv=exportedRows.find(row=>row[0]==='Cloud');
  assert.deepEqual(coverCsv.slice(4,6),[period.start,period.end]);
  assert.notEqual(coverCsv[3],coverCsv[5]);
  assert.deepEqual(cloudCsv.slice(4,6),['—','—']);
  const csvPanel = panel.locator('.connection-csv-export');
  const downloadLink = csvPanel.getByRole('link',{name:'CSV herunterladen',exact:true});
  assert.equal(await downloadLink.getAttribute('download'),download.suggestedFilename());
  await page.waitForTimeout(1200);
  const [repeated] = await Promise.all([page.waitForEvent('download'),downloadLink.click()]);
  assert.equal(repeated.suggestedFilename(),download.suggestedFilename());
  assert.equal(await repeated.failure(),null);
  const bytes = fs.readFileSync(await repeated.path());
  assert.deepEqual([...bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
  assert.equal(bytes.toString('utf8'),csv);
  await csvPanel.getByText('CSV-Text anzeigen',{exact:true}).click();
  const csvText = csvPanel.getByRole('textbox',{name:'CSV-Text',exact:true});
  assert.match(await csvText.inputValue(),/Ø Antwortzeit/);
  assert.equal(await csvText.getAttribute('readonly'),'');
  await page.evaluate(() => {
    window.testCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = () => {throw Error('fixture browser download blocked');};
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('clipboard blocked');}}});
  });
  await exportButton.click();
  await csvPanel.getByRole('status').filter({hasText:'Der Browser konnte den Download nicht starten.'}).waitFor();
  assert.equal(await csvPanel.getByRole('link').count(),0);
  await csvText.waitFor();
  await csvPanel.getByRole('button',{name:'CSV-Text kopieren',exact:true}).click();
  await csvPanel.getByRole('status').filter({hasText:'Automatisches Kopieren ist nicht verfügbar.'}).waitFor();
  assert.equal(await csvText.evaluate(text=>text.selectionStart===0&&text.selectionEnd===text.value.length),true);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async text=>{window.testCopiedCSV=text;};
  });
  await csvPanel.getByRole('button',{name:'CSV-Text kopieren',exact:true}).click();
  await csvPanel.getByRole('status').filter({hasText:'CSV-Text kopiert.'}).waitFor();
  assert.match(await page.evaluate(()=>window.testCopiedCSV),/Ø Antwortzeit/);
  await page.evaluate(() => {
    window.testCsvExport = window.ZepraMonitorExport;
    window.ZepraMonitorExport = undefined;
  });
  await exportButton.click();
  await csvPanel.getByRole('status').filter({hasText:'CSV konnte nicht erstellt werden.'}).waitFor();
  await page.evaluate(() => {
    window.ZepraMonitorExport = window.testCsvExport;
    URL.createObjectURL = window.testCreateObjectURL;
  });
  await page.evaluate(() => {window.testMonitorEmpty=true;});
  await refresh.click();
  await monitor.getByText('Keine Geräte eingerichtet.',{exact:true}).waitFor();
  assert.equal(await exportButton.isDisabled(),true);
  await page.evaluate(() => {window.testMonitorEmpty=false;window.testShadingState='online';});
  await refresh.click();
  await answers.waitFor();
  await toggle('Raffstore').click();
  if(process.env.ZEPRA_TRANSPORT_PREVIEW==='1') await monitor.screenshot({
    path:path.join(__dirname,'../.preview/connection-monitor-list-mobile-'+theme+'.png'),
  });
  await page.setViewportSize({width:1100,height:850});
  await verifyArchive(page);
}

function parseCsv(text) {
  const rows=[],current=[];
  for(const match of text.matchAll(/"((?:[^"]|"")*)"(;|\r\n|$)/g)) {
    current.push(match[1].replaceAll('""','"'));
    if(match[2]!==';')rows.push(current.splice(0));
  }
  return rows;
}

async function verifyArchive(page) {
  const panel=page.locator('#connections-panel'),archive=panel.locator('.connection-monitor-archive');
  const from=archive.getByLabel('Zeitraum von',{exact:true}),to=archive.getByLabel('Zeitraum bis',{exact:true});
  const exportButton=archive.getByRole('button',{name:'Zeitraum-CSV exportieren',exact:true});
  const feedback=archive.locator('.connection-archive-feedback'),retention=archive.getByLabel('Aufbewahrung (Tage)',{exact:true}),saved=archive.locator('.connection-retention-state');
  const apply=archive.getByRole('button',{name:'Übernehmen',exact:true}),refresh=panel.getByRole('button',{name:'Aktualisieren',exact:true});
  await saved.getByText('Gespeicherte Aufbewahrung: 30 Tage.',{exact:true}).waitFor();
  assert.equal(await retention.inputValue(),'30');
  assert.match(await from.inputValue(),/T00:00$/);
  assert.match(await to.inputValue(),/T\d{2}:\d{2}$/);
  assert.match(await archive.textContent(),/einer Minute Auflösung/);
  const configurationBefore=await page.evaluate(()=>JSON.stringify(testConfig));
  for(const value of ['0','91','1.5']) {
    await retention.fill(value);await apply.click();
    await saved.getByText('Bitte eine ganze Zahl zwischen 1 und 90 Tagen eingeben.',{exact:true}).waitFor();
  }
  assert.equal(await page.evaluate(()=>testRetentionCalls.length),0);
  await page.evaluate(()=>{window.testRetentionPending=true;});
  await retention.fill('7');await apply.click();
  await page.waitForFunction(()=>typeof testRetentionComplete==='function');
  assert.ok(!(await saved.textContent()).includes('7 Tage'),'unsaved retention is not presented as saved');
  await page.evaluate(()=>{testRetentionComplete();window.testRetentionPending=false;});
  await saved.getByText('Gespeicherte Aufbewahrung: 7 Tage.',{exact:true}).waitFor();
  assert.match(await archive.textContent(),/bis zu 7 Tage/);
  await page.evaluate(()=>{window.testRetentionFailure=true;});
  await retention.fill('14');await apply.click();
  await saved.getByText('Die neue Aufbewahrung konnte nicht bestätigt werden. Aktualisiere den Archivstatus, bevor du es erneut versuchst.',{exact:true}).waitFor();
  assert.equal(await exportButton.isDisabled(),true);
  await page.evaluate(()=>{window.testRetentionFailure=false;});await refresh.click();
  await saved.getByText('Gespeicherte Aufbewahrung: 7 Tage.',{exact:true}).waitFor();
  await page.evaluate(()=>{window.testInfoFailure=true;});await refresh.click();
  await saved.getByText('Die gespeicherte Aufbewahrung ist nicht bestätigt. Bitte den Archivstatus aktualisieren.',{exact:true}).waitFor();
  assert.equal(await exportButton.isDisabled(),true);
  await page.evaluate(()=>{window.testInfoFailure=false;});await refresh.click();
  await saved.getByText('Gespeicherte Aufbewahrung: 7 Tage.',{exact:true}).waitFor();
  const bounds=await page.evaluate(()=>{
    const pad=n=>String(n).padStart(2,'0'),local=epoch=>{const d=new Date(epoch);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());};
    const to=Math.floor(Date.now()/60000)*60000;
    return {from:to-5*60000,to,fromText:local(to-5*60000),toText:local(to),future:local(to+2*60000),old:local(to-8*86400000),outsideFrom:local(to-4*86400000),outsideTo:local(to-3*86400000)};
  });
  await from.fill('');await exportButton.click();await feedback.getByText(/Bitte Von und Bis vollständig/).waitFor();
  await from.fill(bounds.toText);await to.fill(bounds.toText);await exportButton.click();await feedback.getByText('„Von“ muss vor „Bis“ liegen.',{exact:true}).waitFor();
  await from.fill(bounds.fromText);await to.fill(bounds.future);await exportButton.click();await feedback.getByText(/„Bis“ darf höchstens/).waitFor();
  await from.fill(bounds.old);await to.fill(bounds.toText);await exportButton.click();await feedback.getByText('Der Zeitraum muss innerhalb der letzten 7 Tage liegen.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>testReportCalls.length),0,'invalid ranges never reach the archive API');
  await from.fill(bounds.fromText);
  const [download]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
  const rows=parseCsv(fs.readFileSync(await download.path(),'utf8'));
  assert.deepEqual(rows[0].slice(-3),['Bericht von','Bericht bis (ausschließlich)','Archivabdeckung']);
  assert.equal(rows[1][2],'Nicht aufgezeichnet');
  assert.equal(rows[1][3],'—');assert.equal(rows[1][12],'—');
  assert.equal(rows[1][6],'3');assert.equal(rows[1][7],'1');
  assert.ok(rows[1].at(-1).includes('Archivierte Messungen vorhanden'));
  assert.deepEqual(await page.evaluate(()=>testReportCalls.at(-1)),{from:bounds.from,to:bounds.to});
  await page.evaluate(()=>{window.testReportMode='partial';});
  const [partial]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
  assert.match(fs.readFileSync(await partial.path(),'utf8'),/Das Archiv ist unvollständig/);
  await feedback.getByText(/nur teilweise/).waitFor();
  await page.evaluate(()=>{window.testReportMode='large';});await exportButton.click();
  await feedback.getByText('Der Bericht ist zu groß. Wähle einen kürzeren Zeitraum.',{exact:true}).waitFor();
  await page.evaluate(()=>{window.testReportMode='empty';});await exportButton.click();
  await feedback.getByText(/keine zugeordneten Messungen/).waitFor();
  assert.equal(await panel.locator('.connection-csv-export').isVisible(),false);
  await page.evaluate(()=>{window.testReportMode='normal';});
  await from.fill(bounds.outsideFrom);await to.fill(bounds.outsideTo);await exportButton.click();
  await feedback.getByText(/keine zugeordneten Messungen/).waitFor();
  assert.match(await archive.locator('.connection-archive-availability').textContent(),/Archiv verfügbar von/);
  const reset=panel.getByRole('button',{name:'Zähler zurücksetzen',exact:true}),confirmation=archive.locator('.connection-monitor-reset-confirm');
  await reset.click();await confirmation.waitFor();
  assert.match(await confirmation.textContent(),/Es wird kein Gerät neu gestartet/);
  await confirmation.getByRole('button',{name:'Abbrechen',exact:true}).click();
  assert.equal(await page.evaluate(()=>testResetCalls),0);
  await reset.click();await confirmation.getByRole('button',{name:'Jetzt Zähler zurücksetzen',exact:true}).click();
  await feedback.getByText('Messzähler zurückgesetzt. Das Archiv bleibt erhalten.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>testResetCalls),1);
  assert.equal(await page.evaluate(()=>JSON.stringify(testConfig)),configurationBefore,'monitor preferences/reset do not rewrite device configuration');
  for(const width of [1100,390,320]) {
    await page.setViewportSize({width,height:900});
    assert.equal(await archive.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,'archive controls fit '+width+'px');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  await page.setViewportSize({width:1100,height:850});
}

async function verify(page) {
  const errors = [];
  page.on("pageerror",error => errors.push(error.message));
    const shading = page.frameLocator('#shading-frame');
    const devices = page.frameLocator('#devices-frame');
    const transport = frame => frame.getByLabel('Verbindungsweg',{exact:true});
    const shade = shading.locator('#settings-devices > details').first();
    const dimmerCard = devices.locator('[data-device="dimmer"]');
    const badge = card => card.locator('summary .configured-transport').first();
    const artwork = card => badge(card).locator('path').getAttribute('d');
    async function assertIndicator(card, name, state) {
      const stateLabel = {unknown:'Unbekannt',online:'Erreichbar',offline:'Offline oder veraltet'};
      const title = 'Eingestellter Verbindungsweg: '+name+' · '+stateLabel[state];
      await card.locator('summary .configured-transport[data-state="'+state+'"]').waitFor({state:'attached'});
      assert.equal(await badge(card).getAttribute('aria-label'),title);
      assert.equal(await badge(card).getAttribute('title'),title);
      assert.equal(await badge(card).textContent(),'');
      assert.equal(await card.locator('summary .configured-transport').count(),1);
      assert.equal(await card.locator('summary .connection-status').count(),0);
      const style = await badge(card).evaluate(element=>{
        const {color,backgroundColor}=getComputedStyle(element);
        return {color,backgroundColor};
      });
      const palette = theme==='light'?{online:'rgb(27, 117, 66)',offline:'rgb(180, 35, 48)'}:
        {online:'rgb(124, 219, 153)',offline:'rgb(241, 120, 126)'};
      assert.equal(style.color,state==='unknown'?'rgb(255, 255, 255)':palette[state]);
      if(state==='unknown'&&theme==='light')assert.equal(style.backgroundColor,'rgb(82, 96, 114)');
    }
    async function connectionStyle(frame) {
      return frame.locator('fieldset.device-connection').first().evaluate(panel=>{
        const describe = (node, properties) => properties.map(property=>getComputedStyle(node)[property]);
        const control = ['height','color','backgroundColor','borderColor','borderRadius','fontSize','fontFamily','padding'];
        return {
          fieldset:describe(panel,['display','gap','color','borderColor','borderRadius','padding']),
          select:describe(panel.querySelector('select'),control),
          button:describe(panel.querySelector('.connection-probe button'),control),
        };
      });
    }
    const disabled = (frame,value) => transport(frame).locator('option[value="'+value+'"]').evaluate(option=>option.disabled);
    async function connectionAbove(frame, baseLabels) {
      const connection = await frame.locator('.device-connection').first().boundingBox();
      for (const label of baseLabels) {
        const field = await frame.getByLabel(label).first().boundingBox();
        assert.ok(connection && field && connection.y + connection.height <= field.y,
          'connection settings appear above ' + label);
      }
    }
    await shading.locator('#tab-settings').click();
    await badge(shade).waitFor();
    await assertIndicator(shade,'HTTP','unknown');
    const httpGlyph = await artwork(shade);
    assert.equal(await shading.locator('#overview-panel .configured-transport').count(),0);
    await shading.locator('#tab-overview').click();
    await page.evaluate(()=>{window.testShadingState='online';});
    await shading.locator('#tab-settings').click();
    await assertIndicator(shade,'HTTP','online');
    await shading.locator('#tab-overview').click();
    await page.evaluate(()=>{window.testShadingState='offline';});
    await shading.locator('#tab-settings').click();
    await assertIndicator(shade,'HTTP','offline');
    await page.evaluate(()=>{window.testShadingState='online';});
    assert.equal(await badge(shade).locator('.configured-transport-icon').getAttribute('aria-hidden'),'true');
    await shade.locator('summary').first().click();
    await badge(shade).waitFor({state:'hidden'});
    await connectionAbove(shading,[/Dauerhafte eindeutige ID/,/^Gerätetyp$/]);
    const shadingConnectionStyle = await connectionStyle(shading);
    if(process.env.ZEPRA_TRANSPORT_PREVIEW==='1') await shade.locator('fieldset.device-connection').screenshot({
      path:path.join(__dirname,'../.preview/connection-form-shading-'+theme+'.png'),
    });
    assert.equal(await transport(shading).inputValue(),'http');
    assert.equal(await disabled(shading,'matter'),true);
    await shade.getByText(/Für Matter zuerst IP und Shelly-ID eintragen/).waitFor();
    assert.equal(await shade.getByLabel('Lamellenposition beibehalten').isChecked(),true);
    assert.equal(await shade.locator('.device-connection').getByLabel('Lamellenposition beibehalten').count(),0);
    await shade.getByRole('button',{name:'Gerät prüfen'}).click();
    await shade.getByText('Gerät geprüft',{exact:true}).waitFor();
    await shade.getByText(/Matter unter „Verbindungen“ koppeln/).waitFor();
    assert.equal(await disabled(shading,'websocket'),false);
    assert.equal(await disabled(shading,'matter'),true);
    await page.getByRole('button',{name:'Verbindungen',exact:true}).click();
    await verifyMonitor(page);
    await page.getByRole('button',{name:'System prüfen'}).click();
    await page.getByText('arm64',{exact:true}).waitFor();
    const code = page.getByLabel('Matter-Kopplungscode',{exact:true});
    const pair = page.getByRole('button',{name:'Shelly koppeln',exact:true});
    await code.fill('01234567891');
    assert.equal(await code.getAttribute('type'),'text');
    assert.equal(await pair.isDisabled(),true);
    await page.getByLabel('Der Code gehört zum ausgewählten Shelly und das Kopplungsfenster ist geöffnet.').check();
    await pair.click();
    assert.equal(await code.inputValue(),'');
    await page.getByText(/Gekoppelt\. Matter kann jetzt/).waitFor();
    assert.equal(await page.evaluate(()=>testConfig.shading.devices[0].transport),undefined);
    await page.getByRole('button',{name:'Beschattungen',exact:true}).click();
    await shading.locator('#tab-settings').click();
    await shade.locator('summary').first().click();
    assert.equal(await disabled(shading,'matter'),false);
    await page.evaluate(()=>{window.testShadingState='unknown';});
    await transport(shading).selectOption('matter');
    const restore = shade.getByLabel('Lamellenposition beibehalten');
    assert.equal(await restore.isChecked(),false);
    await restore.check();
    await page.waitForFunction(() => testConfig.shading.devices[0].transport === 'matter' &&
      testConfig.shading.devices[0].preserveSlatPosition === true);
    await assertIndicator(shade,'Matter','unknown');
    const matterGlyph = await artwork(shade);
    assert.notEqual(matterGlyph,httpGlyph);
    await shade.locator('summary').first().click();
    await badge(shade).waitFor();
    await page.setViewportSize({width:390,height:844});
    const mobileMatter=await badge(shade).boundingBox();
    assert.ok(mobileMatter && mobileMatter.x + mobileMatter.width <= 390);
    if(process.env.ZEPRA_TRANSPORT_PREVIEW==='1') await shade.locator('summary').first().screenshot({
      path:path.join(__dirname,'../.preview/transport-shading-'+theme+'.png'),
    });
    await page.setViewportSize({width:1100,height:850});
    await page.getByRole('button',{name:'Andere Shelly-Geräte',exact:true}).click();
    await assertIndicator(dimmerCard,'HTTP','unknown');
    await page.evaluate(()=>{window.testDeviceState='online';});
    await assertIndicator(dimmerCard,'HTTP','online');
    const cloud = devices.locator('[data-device="cover"]');
    await assertIndicator(cloud,'Cloud','unknown');
    const cloudGlyph = await artwork(cloud);
    assert.notEqual(cloudGlyph,httpGlyph);
    assert.notEqual(cloudGlyph,matterGlyph);
    assert.equal(await devices.locator('#overview .configured-transport').count(),0);
    await dimmerCard.locator('summary').first().click();
    await connectionAbove(devices,[/Dauerhafte eindeutige ID/,/^Gerätemodell/]);
    assert.deepEqual(await connectionStyle(devices),shadingConnectionStyle,'connection forms use the same layout and colors');
    if(process.env.ZEPRA_TRANSPORT_PREVIEW==='1') await dimmerCard.locator('fieldset.device-connection').screenshot({
      path:path.join(__dirname,'../.preview/connection-form-devices-'+theme+'.png'),
    });
    assert.equal(await disabled(devices,'matter'),true);
    await transport(devices).selectOption('websocket');
    await page.waitForFunction(() => testConfig.devices[0].transport === 'websocket');
    assert.equal(await page.evaluate(()=>testConfig.devices[0].channels.length),2);
    await assertIndicator(dimmerCard,'WebSocket','online');
    assert.equal(await badge(dimmerCard).locator('svg').getAttribute('viewBox'),'0 0 512 512');
    await dimmerCard.locator('summary').first().click();
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>{window.testDeviceState='stale';});
    await assertIndicator(dimmerCard,'WebSocket','offline');
    const [mobileBadge, mobileTitle] = await Promise.all([
      badge(dimmerCard).boundingBox(),dimmerCard.locator(':scope > summary > .device-title').boundingBox(),
    ]);
    assert.ok(mobileBadge && mobileBadge.x >= 0 && mobileBadge.x + mobileBadge.width <= 390);
    assert.ok(mobileTitle && Math.abs(mobileBadge.y + mobileBadge.height / 2 - mobileTitle.y - mobileTitle.height / 2) <= 1);
    if(process.env.ZEPRA_TRANSPORT_PREVIEW==='1') await dimmerCard.locator('summary').first().screenshot({
      path:path.join(__dirname,'../.preview/transport-devices-'+theme+'.png'),
    });
    await page.setViewportSize({width:1100,height:850});
    await page.getByRole('button',{name:'Allgemeine Einstellungen',exact:true}).click();
    const language = page.locator('#general-language');
    for (const [value,label,exportLabel,textLabel,errorLabel,startLabel,endLabel] of [['en','Connections','Export CSV','CSV text','The browser could not start the download.','Measurement start','Last completed measurement'],['fr','Connexions','Exporter en CSV','Texte CSV','Le navigateur n’a pas pu démarrer le téléchargement.','Début des mesures','Dernière mesure terminée'],['es','Conexiones','Exportar en CSV','Texto CSV','El navegador no pudo iniciar la descarga.','Inicio de las mediciones','Última medición completada']]) {
      await language.selectOption(value);
      await page.getByRole('button',{name:label,exact:true}).click();
      const exportButton = page.locator('#connections-panel').getByRole('button',{name:exportLabel,exact:true});
      await page.evaluate(()=>{URL.createObjectURL=()=>{throw Error('fixture browser download blocked');};});
      await exportButton.click();
      const exportPanel = page.locator('#connections-panel .connection-csv-export');
      await exportPanel.getByRole('textbox',{name:textLabel,exact:true}).waitFor();
      await exportPanel.getByRole('status').filter({hasText:errorLabel}).waitFor();
      const csvText=await exportPanel.getByRole('textbox',{name:textLabel,exact:true}).inputValue();
      assert.ok(csvText.includes('"'+startLabel+'";"'+endLabel+'"'));
      await page.locator('#connections-panel [data-metric=measurementStart] dt').first().filter({hasText:startLabel}).waitFor({state:'attached'});
      await page.locator('#connections-panel [data-metric=measurementEnd] dt').first().filter({hasText:endLabel}).waitFor({state:'attached'});
      const archiveWords={
        en:{from:'Period from',to:'Period to',retention:'Retention (days)',export:'Export period CSV',report:'Report from',unknown:'Not recorded',reset:'Reset counters',cancel:'Cancel',large:'The report is too large. Select a shorter period.'},
        fr:{from:'Début de la période',to:'Fin de la période',retention:'Conservation (jours)',export:'Exporter la période en CSV',report:'Début du rapport',unknown:'Non enregistré',reset:'Réinitialiser les compteurs',cancel:'Annuler',large:'Le rapport est trop volumineux. Choisissez une période plus courte.'},
        es:{from:'Inicio del período',to:'Fin del período',retention:'Conservación (días)',export:'Exportar CSV del período',report:'Inicio del informe',unknown:'No registrado',reset:'Restablecer contadores',cancel:'Cancelar',large:'El informe es demasiado grande. Selecciona un período más corto.'},
      }[value];
      const archive=page.locator('#connections-panel .connection-monitor-archive');
      assert.equal(await archive.getByLabel(archiveWords.retention,{exact:true}).inputValue(),'7');
      const inputs=archive.locator('input[type="datetime-local"]');
      await inputs.evaluateAll(nodes=>{
        const pad=n=>String(n).padStart(2,'0'),end=Math.floor(Date.now()/60000)*60000;
        [end-5*60000,end].forEach((value,index)=>{const d=new Date(value);nodes[index].value=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());});
      });
      assert.equal(await archive.getByLabel(archiveWords.from,{exact:true}).count(),1);
      assert.equal(await archive.getByLabel(archiveWords.to,{exact:true}).count(),1);
      await page.evaluate(()=>{window.testReportMode='large';});
      await archive.getByRole('button',{name:archiveWords.export,exact:true}).click();
      await archive.locator('.connection-archive-feedback').getByText(archiveWords.large,{exact:true}).waitFor();
      await page.evaluate(()=>{window.testReportMode='normal';});
      await archive.getByRole('button',{name:archiveWords.export,exact:true}).click();
      const historicalText=exportPanel.getByRole('textbox',{name:textLabel,exact:true});
      await historicalText.waitFor();
      assert.ok((await historicalText.inputValue()).includes('"'+archiveWords.report+'"'));
      assert.ok((await historicalText.inputValue()).includes(archiveWords.unknown));
      await page.locator('#connections-panel').getByRole('button',{name:archiveWords.reset,exact:true}).click();
      await archive.locator('.connection-monitor-reset-confirm').getByRole('button',{name:archiveWords.cancel,exact:true}).click();
      await page.evaluate(()=>{URL.createObjectURL=window.testCreateObjectURL;});
      await page.locator('[data-area="general"]').click();
    }
    assert.deepEqual(errors,[]);
    console.log('Connections browser checks passed ('+theme+').');
}

module.exports={config,mock,verify};
if(require.main===module){
  const {spawnSync}=require("node:child_process");
  const result=spawnSync(process.execPath,[path.join(__dirname,"ui-browser.cjs")],{stdio:"inherit",env:{...process.env,ZEPRA_CONNECTION_TEST:"1"}});
  process.exitCode=result.status??1;
}
