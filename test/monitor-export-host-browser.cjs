'use strict';
// Exercise CSV downloads inside Homebridge's actual sandbox flags and CSP.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const useFirefox = process.env.ZEPRA_CSV_BROWSER === 'firefox';
if(useFirefox)process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(__dirname,'../.preview/playwright-browsers');
const {chromium,firefox} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source = fs.readFileSync(path.join(__dirname,'../homebridge-ui/public/monitor-export.js'),'utf8');
const policy = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src * data:; connect-src *; font-src 'self' data:; frame-ancestors 'self'; frame-src 'self'";
const sandbox = 'allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads allow-forms';
(async()=>{
  const server = http.createServer((request,response)=>{
    response.setHeader('Content-Type','text/html; charset=utf-8');
    if (request.url === '/host') {
      response.end('<iframe title="Plugin settings" id="plugin" sandbox="'+sandbox+'" src="/plugin"></iframe>');
      return;
    }
    response.setHeader('Content-Security-Policy',policy);
    response.end('<button id="export">Export CSV</button><div id="result"></div><script>'+source+'</script><script>'+`
      let current;
      document.getElementById('export').onclick=()=>{
        current?.dispose();
        current=ZepraMonitorExport.prepare(['Gerät','Ø Antwortzeit'],[['Büro',42]]);
        const link=document.createElement('a');link.textContent='Download CSV';
        link.href=current.url;if(!current.navigation)link.download=current.filename;
        link.target='_blank';link.rel='noopener';link.dataset.filename=current.filename;
        document.getElementById('result').replaceChildren(link);
      };
    </script>`);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const downloadsPath = path.join(__dirname,'../.preview/csv-downloads-'+(useFirefox?'firefox':'edge'));
  fs.mkdirSync(downloadsPath,{recursive:true});
  let browser,context;
  if(useFirefox)context=await firefox.launchPersistentContext(path.join(__dirname,'../.preview/csv-firefox-profile'),{headless:true,acceptDownloads:true,downloadsPath});
  else{browser=await chromium.launch({headless:true,downloadsPath,...(process.env.PLAYWRIGHT_CHANNEL==='bundled'?{}:{channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'})});context=await browser.newContext({acceptDownloads:true});}
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/host');
    const plugin = page.frameLocator('#plugin');
    await plugin.getByRole('button',{name:'Export CSV',exact:true}).click();
    const link = plugin.getByRole('link',{name:'Download CSV',exact:true});
    const filename = await link.getAttribute('data-filename');
    if(useFirefox)assert.equal(await link.getAttribute('download'),null,'Firefox uses a direct new-tab navigation without the download attribute');
    else assert.equal(await link.getAttribute('download'),filename,'other browsers keep the explicit download filename');
    // A real normal click, matching the reported Firefox failure, starts the save.
    const [download] = await Promise.all([page.waitForEvent('download'),link.click()]);
    assert.equal(await download.failure(),null);
    assert.equal(download.suggestedFilename(),filename,'a named File retains the CSV filename');
    const csv = fs.readFileSync(await download.path());
    assert.deepEqual([...csv.subarray(0,3)],[0xef,0xbb,0xbf]);
    assert.match(csv.toString('utf8'),/"Büro";"42"/);
    await page.waitForTimeout(1200);
    const [second] = await Promise.all([page.waitForEvent('download'),link.click()]);
    assert.equal(await second.failure(),null);
    assert.equal(second.suggestedFilename(),download.suggestedFilename());
    assert.deepEqual(fs.readFileSync(await second.path()),csv,'the host-framed download remains available after a delayed save');
    assert.deepEqual(errors,[]);
    console.log('CSV host sandbox/CSP normal-link checks passed ('+(useFirefox?'Firefox':'Edge')+').');
  } finally {
    await context.close();
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
