'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function api() {
  const window={addEventListener(){}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../homebridge-ui/public/connections'),'utf8'),{window,Intl});
  return window.ZepraConnections;
}

test('period boundaries require complete local minutes and reject DST gaps and repeated times',()=>{
  const old=process.env.TZ;
  process.env.TZ='Europe/Berlin';
  try {
    const {parseLocalMinute}=api();
    assert.equal(parseLocalMinute('2026-12-01T10:00'),Date.parse('2026-12-01T10:00:00+01:00'));
    assert.equal(parseLocalMinute('2026-10-25T03:00'),Date.parse('2026-10-25T03:00:00+01:00'));
    for(const text of ['',null,'2026-12-01','2026-12-01T10:0','2026-12-01T10:00:30','2026-02-29T10:00','2026-03-29T02:30','2026-10-25T02:30']) {
      assert.ok(Number.isNaN(parseLocalMinute(text)),String(text));
    }
  } finally {if(old===undefined)delete process.env.TZ;else process.env.TZ=old;}
});

test('historical CSV records do not present live states, readings or update timestamps as past observations',()=>{
  const {monitorRecord}=api();
  const start=Date.UTC(2026,11,1,8),end=start+60000;
  for(const [language,label] of [['de','Nicht aufgezeichnet'],['en','Not recorded'],['fr','Non enregistré'],['es','No registrado']]) {
    const {values}=monitorRecord({name:'Archive host',transport:'http',historical:true,status:'online',updatedAt:Date.now(),values:{CurrentTemperature:99},interruptions:4,metrics:{requests:3,timeouts:1,errors:1,averageMs:42,sinceAt:start,updatedAt:end}},language);
    assert.equal(values.state,label);
    assert.equal(values.readings,'—');
    assert.equal(values.updated,'—');
    assert.equal(values.interruptions,'—');
    assert.notEqual(values.measurementStart,'—');
    assert.notEqual(values.measurementEnd,'—');
    assert.equal(values.requests,'3');
    assert.equal(values.timeouts,'1');
  }
});

test('measurement ranges remain unavailable for missing timestamps or zero completed measurements',()=>{
  const {monitorRecord}=api();
  const empty=monitorRecord({name:'No samples',transport:'http',metrics:{requests:0,sinceAt:Date.now()-60000,updatedAt:Date.now()}},'de').values;
  assert.equal(empty.measurementStart,'—');assert.equal(empty.measurementEnd,'—');
  const missing=monitorRecord({name:'No times',transport:'http',updatedAt:Date.now(),metrics:{requests:3}},'de').values;
  assert.equal(missing.measurementStart,'—');assert.equal(missing.measurementEnd,'—');
});
