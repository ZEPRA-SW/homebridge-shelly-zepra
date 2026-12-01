'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');

for (const base of ['../homebridge-ui/public/devices/','../engines/universal/homebridge-ui/public/']) {
  const O = require(base+'overview');
  const I = require(base+'i18n');
  test(base+'BLU Motion ZB retains zero and displays categorical light states', () => {
    const device = {bthome:[{id:'Keep:MotionZB',name:'Flur ZB',deviceComponent:'bthomedevice:200'}]};
    for (const [value,label] of [[0,'Dunkel'],[1,'Dämmerung'],[2,'Hell']]) {
      const data = {bthome:[{id:'Keep:MotionZB',deviceComponent:'bthomedevice:200',readings:[
        {component:'bthomesensor:202',type:'lightLevel',metric:'LightLevel',unit:'',values:{LightLevel:value}},
      ]}]};
      const [row] = O.rows(device,data,true);
      assert.equal(row.sensorId,'Keep:MotionZB');
      assert.equal(row.deviceComponent,'bthomedevice:200');
      assert.equal(row.component,'bthomesensor:202');
      assert.deepEqual(row.values,{LightLevel:value});
      assert.equal(row.values.CurrentAmbientLightLevel,undefined);
      assert.deepEqual(O.signal(row,true),{state:'reading',label});
    }
  });
  test(base+'invalid, missing and faulted light levels stay unknown', () => {
    for (const value of [-1,3,1.5,NaN,null,undefined,'1',false]) {
      const row = {kind:'sensor',type:'lightLevel',values:{LightLevel:value}};
      assert.deepEqual(O.signal(row,true),{state:'unknown',label:'Unbekannt'});
    }
    assert.deepEqual(O.signal({type:'lightLevel',fault:true,values:{LightLevel:0}},true),{state:'unknown',label:'Unbekannt'});
    assert.deepEqual(O.signal({type:'lightLevel',values:{LightLevel:1}},false),{state:'unknown',label:'Unbekannt'});
  });
  test(base+'categorical light support leaves motion and measured lux unchanged', () => {
    assert.deepEqual(O.signal({kind:'sensor',type:'motion',values:{MotionDetected:false}},true),{state:'inactive',label:'Keine Bewegung'});
    assert.deepEqual(O.signal({kind:'sensor',type:'motion',values:{MotionDetected:true}},true),{state:'active',label:'Bewegung'});
    assert.deepEqual(O.signal({kind:'sensor',type:'lux',values:{CurrentAmbientLightLevel:42}},true),{state:'reading',label:'Sensor'});
  });
  test(base+'light levels and model explanation are translated in all supported languages', () => {
    const expected = {de:['Helligkeitsstufe','Dunkel','Dämmerung','Hell'],en:['Light level','Dark','Twilight','Bright'],fr:['Niveau de luminosité','Sombre','Pénombre','Clair'],es:['Nivel de luz','Oscuro','Penumbra','Luminoso']};
    const hint = 'Der BLU Motion ZB meldet die Helligkeitsstufen Dunkel, Dämmerung und Hell. Es wird kein Lux-Wert übertragen.';
    for (const [language,labels] of Object.entries(expected)) {
      assert.deepEqual(['Helligkeitsstufe','Dunkel','Dämmerung','Hell'].map(text=>I.translate(text,language)),labels);
      assert.ok(I.translate(hint,language).includes('BLU Motion ZB'));
      if (language!=='de') assert.notEqual(I.translate(hint,language),hint);
    }
  });
}
