'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {serialize} = require('../homebridge-ui/public/monitor-export');
const fs = require('node:fs');
const vm = require('node:vm');

test('connection CSV preserves visual order, units and multi-line measurement history', () => {
  const csv = serialize(['Gerät', 'Ø Antwortzeit', 'Vergleich'], [
    ['Raffstore "Büro"; Nord', '7.646 ms', 'HTTP · 120 ms\nMatter · 18 ms'],
    ['Dimmer', '15 ms', '—'],
  ]);
  assert.equal(csv, '\uFEFF"Gerät";"Ø Antwortzeit";"Vergleich"\r\n' +
    '"Raffstore ""Büro""; Nord";"7.646 ms";"HTTP · 120 ms\nMatter · 18 ms"\r\n' +
    '"Dimmer";"15 ms";"—"\r\n');
});

test('connection CSV neutralizes formula-like device names for spreadsheet use', () => {
  const csv = serialize(['Gerät'], [['=1+1'], ['\t@B2'], ['  -4+2'], ['＋1+1'], ['Licht - Büro']]);
  assert.equal(csv, '\uFEFF"Gerät"\r\n"\'=1+1"\r\n"\'\t@B2"\r\n"\'  -4+2"\r\n' +
    '"\'＋1+1"\r\n"Licht - Büro"\r\n');
});

function browserExport(overrides = {}) {
  const callbacks = {}, revoked = [], blobs = [];
  const window = {addEventListener:(name,callback) => {callbacks[name]=callback;}};
  const URL = {
    createObjectURL(blob) {blobs.push(blob);return 'blob:fixture-'+blobs.length;},
    revokeObjectURL(url) {revoked.push(url);},
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../homebridge-ui/public/monitor-export'),'utf8'),
    {window,Blob,URL,...overrides});
  return {api:window.ZepraMonitorExport,callbacks,revoked,blobs};
}

test('connection CSV snapshot retains its Blob URL until explicitly replaced or closed', async () => {
  const browser = browserExport();
  const current = browser.api.prepare(['Gerät'],[['Büro']]);
  assert.match(current.filename,/^shelly-zepra-verbindungen-.*\.csv$/);
  assert.equal(current.url,'blob:fixture-1');
  assert.equal(current.text,serialize(['Gerät'],[['Büro']]));
  assert.deepEqual(browser.revoked,[]);
  const bytes = new Uint8Array(await browser.blobs[0].arrayBuffer());
  assert.deepEqual(Array.from(bytes.slice(0,3)),[0xef,0xbb,0xbf]);
  current.dispose();
  current.dispose();
  assert.deepEqual(browser.revoked,['blob:fixture-1']);
  const next = browser.api.prepare(['Gerät'],[['Wohnen']]);
  browser.callbacks.pagehide();
  assert.deepEqual(browser.revoked,['blob:fixture-1',next.url]);
});

test('connection CSV preserves complete text when the browser refuses Blob URLs', () => {
  const {api,callbacks} = browserExport({URL:{createObjectURL(){throw Error('downloads unavailable');}}});
  const current = api.prepare(['Gerät'],[['=1+1']]);
  assert.equal(current.url,undefined);
  assert.equal(current.text,serialize(['Gerät'],[['=1+1']]));
  assert.doesNotThrow(() => {current.dispose();callbacks.pagehide();});
});

test('Firefox CSV uses named File navigation while other browsers retain the download filename route', () => {
  class BrowserFile extends Blob {
    constructor(parts,name,options) {super(parts,options);this.name=name;}
  }
  const firefox = browserExport({File:BrowserFile,navigator:{userAgent:'Mozilla/5.0 Firefox/153.0'}});
  const navigation = firefox.api.prepare(['Gerät'],[['Flur']]);
  assert.equal(navigation.navigation,true);
  assert.equal(firefox.blobs[0].name,navigation.filename);
  assert.equal(firefox.blobs[0].type,'text/csv;charset=utf-8');
  const chromium = browserExport({navigator:{userAgent:'Mozilla/5.0 Chrome/151.0 Edg/151.0'}});
  assert.equal(chromium.api.prepare(['Gerät'],[['Flur']]).navigation,false);
});
