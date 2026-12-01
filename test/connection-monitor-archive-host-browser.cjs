'use strict';
// Test the real period-export UI inside the Homebridge sandbox in Firefox.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(__dirname,'../.preview/playwright-browsers');
const {firefox}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {mock}=require('./connections-browser.cjs');
const pub=path.join(__dirname,'../homebridge-ui/public'),prefix='/api/plugins/settings-ui/homebridge-shelly-zepra/';
const policy="default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src * data:; connect-src *; font-src 'self' data:; frame-ancestors 'self'; frame-src 'self'";
const sandbox='allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads allow-forms';
async function verifyRetentionLayout(page,plugin) {
  const before=process.env.ZEPRA_RETENTION_LAYOUT_BEFORE==='1',theme=process.env.ZEPRA_TEST_THEME==='light'?'light':'dark',results=[];
  const names={de:{days:'Aufbewahrung (Tage)',apply:'Übernehmen'},en:{days:'Retention (days)',apply:'Apply'},fr:{days:'Conservation (jours)',apply:'Appliquer'},es:{days:'Conservación (días)',apply:'Aplicar'}};
  for(const width of [1100,390])for(const language of ['de','en','fr','es']) {
    await page.setViewportSize({width,height:1000});
    await plugin.locator('[data-area="general"]').click();
    await plugin.locator('#general-language').selectOption(language);
    await plugin.locator('[data-area="connections"]').click();
    const archive=plugin.locator('.connection-monitor-archive'),input=archive.getByLabel(names[language].days,{exact:true}),button=archive.getByRole('button',{name:names[language].apply,exact:true});
    await input.waitFor();
    const inputBox=await input.boundingBox(),buttonBox=await button.boundingBox();
    assert.ok(inputBox&&buttonBox);
    if(!before) {
      assert.equal(inputBox.height,buttonBox.height,'equal control height in '+language+' '+theme+' '+width);
      assert.ok(Math.abs(inputBox.y-buttonBox.y)<=0.25,'equal top edge in '+language+' '+theme+' '+width+' '+JSON.stringify({inputBox,buttonBox}));
      assert.ok(Math.abs(inputBox.y+inputBox.height-buttonBox.y-buttonBox.height)<=0.25,'equal bottom edge');
      assert.ok(buttonBox.x>=inputBox.x+inputBox.width+10,'button stays beside the field');
      assert.equal(await button.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,'translated button label fits');
      await input.focus();await input.press('Tab');
      assert.equal(await button.evaluate(node=>document.activeElement===node),true,'keyboard focus moves from field to apply');
      assert.equal(await button.evaluate(node=>getComputedStyle(node).outlineStyle!=='none'&&parseFloat(getComputedStyle(node).outlineWidth)>=2),true,'keyboard focus remains visible');
      assert.equal(await input.getAttribute('aria-label'),names[language].days);
      await button.evaluate(node=>node.blur());
    }
    const row=input.locator('..').locator('..');
    await row.screenshot({path:path.join(__dirname,'../.preview/retention-row-'+(before?'before':'after')+'-'+theme+'-'+language+'-'+width+'.png')});
    results.push({theme,language,width,input:inputBox,button:buttonBox});
  }
  fs.writeFileSync(path.join(__dirname,'../.preview/retention-layout-'+(before?'before':'after')+'-'+theme+'.json'),JSON.stringify(results,null,2));
  console.log('Retention control layout '+(before?'baseline recorded':'checks passed')+' ('+theme+', de/en/fr/es, desktop/mobile).');
}
(async()=>{
  const server=http.createServer((request,response)=>{
    if(request.url==='/host'){response.setHeader('Content-Type','text/html');response.end('<iframe id="plugin" title="Plugin settings" width="100%" height="1000" sandbox="'+sandbox+'" src="'+prefix+'index.html"></iframe>');return;}
    const url=new URL(request.url,'http://127.0.0.1');
    if(!url.pathname.startsWith(prefix)){response.writeHead(404).end();return;}
    const relative=url.pathname.slice(prefix.length),file=path.resolve(pub,relative);
    if(!file.startsWith(pub+path.sep)||relative!== 'index.html'&&relative.endsWith('.html')){response.writeHead(404).end();return;}
    try{
      let data=fs.readFileSync(file);
      if(relative==='index.html'){
        response.setHeader('Content-Security-Policy',policy);
        data='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+data.toString().replace('<script src="app.js">','<script>'+mock+'</script><script src="app.js">')+'<script>window.testReady();</script></body></html>';
      }
      response.setHeader('Content-Type',relative.endsWith('.js')?'application/javascript':relative.endsWith('.css')?'text/css':relative.endsWith('.png')?'image/png':'text/html;charset=utf-8');response.end(data);
    }catch{response.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const context=await firefox.launchPersistentContext(path.join(__dirname,'../.preview/csv-firefox-archive-profile'),{headless:true,acceptDownloads:true,downloadsPath:path.join(__dirname,'../.preview/csv-firefox-archive-downloads'),timezoneId:'Europe/Berlin'});
  try{
    const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/host');
    const plugin=page.frameLocator('#plugin');
    await plugin.getByRole('button',{name:'Verbindungen',exact:true}).click();
    if(process.env.ZEPRA_RETENTION_LAYOUT_ONLY==='1'){await verifyRetentionLayout(page,plugin);return;}
    const archive=plugin.locator('.connection-monitor-archive');
    await archive.locator('.connection-retention-state').getByText('Gespeicherte Aufbewahrung: 30 Tage.',{exact:true}).waitFor();
    await archive.getByLabel('Zeitraum von',{exact:true}).evaluate(input=>{
      const end=Math.floor(Date.now()/60000)*60000,start=new Date(end-5*60000),pad=n=>String(n).padStart(2,'0');
      input.value=start.getFullYear()+'-'+pad(start.getMonth()+1)+'-'+pad(start.getDate())+'T'+pad(start.getHours())+':'+pad(start.getMinutes());
    });
    await plugin.locator('#connections-panel').evaluate(()=>{
      // Simulate an ignored automatic save; the explicit normal link must still work.
      window.testAnchorClick=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){if(!this.href.startsWith('blob:'))return window.testAnchorClick.call(this);};
    });
    await archive.getByRole('button',{name:'Zeitraum-CSV exportieren',exact:true}).click();
    const link=plugin.locator('.connection-csv-export').getByRole('link',{name:'CSV herunterladen',exact:true});
    await link.waitFor();
    assert.equal(await link.getAttribute('download'),null);
    assert.equal(await link.getAttribute('target'),'_blank');
    await plugin.locator('#connections-panel').evaluate(()=>{HTMLAnchorElement.prototype.click=window.testAnchorClick;});
    const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
    assert.equal(await download.failure(),null);
    assert.match(download.suggestedFilename(),/^shelly-zepra-verbindungen-.*\.csv$/);
    const bytes=fs.readFileSync(await download.path()),csv=bytes.toString('utf8');
    assert.deepEqual([...bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
    assert.match(csv,/Bericht von/);assert.match(csv,/Nicht aufgezeichnet/);assert.match(csv,/Messbeginn/);
    await page.waitForTimeout(1200);
    const [again]=await Promise.all([page.waitForEvent('download'),link.click()]);
    assert.deepEqual(fs.readFileSync(await again.path()),bytes);
    assert.deepEqual(errors,[]);
    console.log('Firefox historical CSV normal-link host/CSP checks passed.');
  }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
