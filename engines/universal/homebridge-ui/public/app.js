'use strict';
(() => {
  const $=id=>document.getElementById(id),M=window.ShellyModels;
  const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  const newId=()=> 'shelly-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  let blocks=[],cfg,schema,serial=0,revision=0,tail=Promise.resolve(),dragged=null,dragState=null;
  let statusData=null,view='settings';
  function paintStatus(){
    for(const card of document.querySelectorAll('.device-settings')){
      const indicator=card.querySelector('.configured-transport,.connection-status');if(!indicator)continue;
      const state=window.ShellyStatus.state(statusData,card.shellyDevice);
      const labels={online:t('Online – aktuelle Daten empfangen'),offline:t('Offline – keine aktuellen Daten'),unknown:t('Status unbekannt – speichern und Homebridge neu starten oder Status derzeit nicht verfügbar')};
      const power=card.querySelector('.power-values');if(power){power.replaceChildren();const row=statusData?.devices?.find(r=>r.target===window.ShellyStatus.target(card.shellyDevice));
        if(state!=='online'||!row?.measurements?.length)hint(power,'Keine aktuellen Leistungsdaten');
        else {const nf=new Intl.NumberFormat(locale(),{maximumFractionDigits:3});for(const r of row.measurements){const line=el('div',undefined,'power-row');line.append(el('strong',r.name||r.component));for(const [k,unit] of [['Power','W'],['Energy','kWh'],['Voltage','V'],['Current','A'],['ReturnedEnergy','kWh '+t('Einspeisung')],['Frequency','Hz'],['PowerFactor',t('Leistungsfaktor')],['ApparentPower','VA'],['ReactivePower','var']])if(Number.isFinite(r.values?.[k]))line.append(el('span',nf.format(r.values[k])+' '+unit));power.append(line);}if(Number.isFinite(row.checkedAt))hint(power,t('Stand: {time}',{time:new Date(row.checkedAt).toLocaleTimeString(locale())}));}}
      if(indicator.matches('.configured-transport'))parent.ZepraConnections.settingsStatus(indicator,state,cfg.language);
      else{indicator.dataset.state=state;indicator.title=labels[state];indicator.setAttribute('aria-label',labels[state]);}
    }
    renderOverview();
  }
  async function refreshStatus(){
    let timeout;
    try{statusData=await Promise.race([homebridge.request('/status'),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error()),7000);})]);}catch{statusData=null;}finally{clearTimeout(timeout);}
    paintStatus();setTimeout(refreshStatus,5000);
  }
  const I=window.ShellyDeviceI18n,t=(text,params={})=>I.translate(text,cfg?.language,params),locale=()=>I.locale(cfg?.language);
  const def=(title,type='string',extra={})=>({title,type,...extra});
  const button=(label,fn,icon,disabled=false)=>{const b=el('button',icon||t(label));b.type='button';b.title=t(label);b.setAttribute('aria-label',t(label));b.disabled=disabled;b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();fn();});return b;};
  const hint=(parent,text)=>parent.append(el('p',t(text),'hint'));
  function validation(){
    const ids=new Set(),hardware=new Set();
    const fail=(d,index,error)=>t('Gerät „{name}“: {error}',{name:[d.name,d.id].find(value=>typeof value==='string'&&value.trim())||'#'+(index+1),error:t(error)});
    for(const [index,d] of (cfg.devices||[]).entries()){
      if(d.rebootEnabled!==undefined&&typeof d.rebootEnabled!=='boolean'||d.rebootTime!==undefined&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(d.rebootTime)||d.rebootEnabled===true&&!d.rebootTime)return fail(d,index,'Neustartzeit als HH:MM eingeben.');
      if (d.buttonTileMode !== undefined && !['grouped', 'separate'].includes(d.buttonTileMode)) return fail(d,index,"Taster in Apple Home: gemeinsames Gerät oder Einzelgeräte auswählen.");
      if(d.tileMode!==undefined&&!['separate','grouped'].includes(d.tileMode))return fail(d,index,'HomeKit-Kacheln auswählen.');
      if(d.modelId!==undefined&&(!M.get(d.modelId)||(M.get(d.modelId).cloudOnly&&d.connection!=='cloud')))return fail(d,index,'Bitte ein Shelly-Modell auswählen.');
      const cloud=d.connection==='cloud';
      if(![d.id,d.name,...(cloud?[d.cloudDeviceId,d.cloudServer,d.cloudKey]:[d.host,d.shellyDeviceId])].every(v=>typeof v==='string'&&v.trim()))return fail(d,index,'Pflichtfelder ergänzen.');
      if(ids.has(d.id))return fail(d,index,'ID doppelt.');ids.add(d.id);
      const hw=(cloud?d.cloudDeviceId:d.shellyDeviceId).toLowerCase().replace(/:/g,'');if(!(cloud?/^[a-f0-9]{6,12}$/:/^(?:[a-f0-9]{12}|shelly[a-z0-9-]+-[a-f0-9]{12})$/).test(hw))return fail(d,index,'Shelly-Geräte-ID prüfen.');
      if(hardware.has(hw.slice(-12).replace(/^0+/,'')))return fail(d,index,'Shelly-Hardware doppelt.');hardware.add(hw.slice(-12).replace(/^0+/,''));
      if(cloud){try{const u=new URL(d.cloudServer.includes('://')?d.cloudServer:'https://'+d.cloudServer);if(u.protocol!=='https:'||!/^shelly-[a-z0-9-]+\.shelly\.cloud$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw 0;}catch{return fail(d,index,'Cloud-Serveradresse prüfen.');}if(d.rebootEnabled===true||d.thermostat===true||(d.virtualComponents||[]).some(v=>v.enabled!==false)||(d.inputs||[]).some(i=>i.enabled!==false&&i.mode==='button'))return fail(d,index,'Cloud: lokale Sonderfunktionen deaktivieren.');}
      else try{const u=new URL(d.host.includes('://')?d.host:'http://'+d.host);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!(/^(\d{1,3}\.){3}\d{1,3}$/.test(u.hostname)||u.hostname.startsWith('[')))throw 0;}catch{return fail(d,index,'IP-Adresse prüfen.');}
      for(const [field,key] of [['channels','component'],['inputs','component'],['bthome','id'],['bthome','deviceComponent'],['virtualComponents','component']]){const values=(d[field]||[]).map(x=>x[key]);if(new Set(values).size!==values.length)return fail(d,index,'Komponente/ID doppelt.');}
      for(const c of d.channels||[])if((c.minKelvin||2700)>=(c.maxKelvin||6500)||(c.minBrightness??0)>=(c.maxBrightness??100)||c.onBrightness!==undefined&&(c.onBrightness<(c.minBrightness??0)||c.onBrightness>(c.maxBrightness??100)))return fail(d,index,'Helligkeits-/Farbtemperaturgrenzen prüfen.');
      for(const v of d.virtualComponents||[])if(!/^(boolean|button):2\d\d$/.test(v.component)||!v.name?.trim()||(v.component.startsWith('boolean:')?v.mode!=='switch':!['trigger','events'].includes(v.mode)))return fail(d,index,'Virtuelle Komponente prüfen.');
      const bids=new Set();for(const b of d.bthome||[]){if(bids.has(b.id))return fail(d,index,'BTHome-ID doppelt.');bids.add(b.id);}
      if(d.addons?.[0]?.inputId===d.addons?.[0]?.inputId2&&d.addons?.[0]?.inputId!==undefined)return fail(d,index,'Add-on-Eingangsnummern müssen verschieden sein.');
    }
    if($('settings').checkValidity())return '';
    const d=$('settings').querySelector(':invalid')?.closest('.device-settings')?.shellyDevice;
    return d?fail(d,cfg.devices.indexOf(d),'Eingaben prüfen.'):t('Eingaben prüfen.');
  }
  function changed(){
    $('message').textContent=validation();homebridge.disableSaveButton();const snapshot=structuredClone(blocks),current=++revision;
    tail=tail.catch(()=>{}).then(()=>homebridge.updatePluginConfig(snapshot)).then(()=>{if(current===revision&&!validation())homebridge.enableSaveButton();}).catch(()=>{$('message').textContent=t('Einstellungen konnten nicht übernommen werden.');homebridge.disableSaveButton();});
  }
  function fields(parent,definition,object,onChange){
    const grid=el('div',undefined,'fields');parent.append(grid);
    for(const [key,d] of Object.entries(definition.properties||{})){
      if(key.startsWith('_')||['devices','platform','accessory'].includes(key))continue;
      if(d.type==='array'){list(grid,key,d,object);continue;}
      const wrap=el('div',undefined,'field'+(d.type==='boolean'?' check':'')),label=el('label',t(d.title||key)+(definition.required?.includes(key)?' *':''));
      const input=el(d.enum?'select':'input');input.id='field-'+(++serial);label.htmlFor=input.id;
      if(d.enumGroups){const placeholder=el('option',t(d.enumNames?.[0]||d.enum[0]));placeholder.value=d.enum[0];input.append(placeholder);for(const group of d.enumGroups){const node=el('optgroup');node.label=group.labels.map(t).join(' / ');for(const m of group.models){const option=el('option',t(m.label));option.value=m.id;node.append(option);}input.append(node);}}
      else if(d.enum)d.enum.forEach((v,i)=>{const option=el('option',t(d.enumNames?.[i]||v));option.value=v;input.append(option);});
      else input.type=d.format==='password'?'password':d.type==='boolean'?'checkbox':['number','integer'].includes(d.type)?'number':'text';
      const value=object[key]??d.default;if(input.type==='checkbox')input.checked=value===true;else input.value=value??'';
      input.required=definition.required?.includes(key)||false;if(d.pattern)input.pattern=d.pattern;if(d.minLength)input.minLength=d.minLength;
      if(d.minimum!==undefined)input.min=d.minimum;if(d.maximum!==undefined)input.max=d.maximum;if(input.type==='number')input.step=d.type==='integer'?'1':'any';
      input.addEventListener(input.tagName==='SELECT'||input.type==='checkbox'||d.rebuildOnChange?'change':'input',()=>{
        const next=input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?undefined:Number(input.value)):input.value;
        if(next===undefined)delete object[key];else object[key]=next;
        if(key==='language')render();onChange?.(key,next);changed();
      });
      if(d.type==='boolean'){const text=el('div');text.append(label);if(d.description)hint(text,d.description);wrap.append(input,text);}else{wrap.append(label,input);if(d.description)hint(wrap,d.description);}
      grid.append(wrap);
    }
  }
  function list(parent,key,d,object){
    const section=el('section',undefined,'list');section.append(el('h3',t(d.title||key)));const items=object[key]||[];
    items.forEach((item,index)=>{const row=el('div',undefined,'row');if(d.items.type==='integer'){const input=el('input');input.type='number';input.min=d.items.minimum;input.max=d.items.maximum;input.step=1;input.required=true;input.value=item;input.setAttribute('aria-label',t(d.title));input.addEventListener('input',()=>{items[index]=Number(input.value);changed();});row.append(input);}else fields(row,d.items,item);row.append(button('Entfernen',()=>{items.splice(index,1);render();changed();}));section.append(row);});
    section.append(button('Hinzufügen',()=>{object[key]??=[];object[key].push(d.items.type==='integer'?0:Object.fromEntries(Object.entries(d.items.properties||{}).filter(([,v])=>v.default!==undefined).map(([k,v])=>[k,v.default])));render();changed();},'+ '+t('Hinzufügen')));parent.append(section);
  }
  function card(title,kind,open=false){const details=el('details',undefined,kind);details.open=open;const summary=el('summary');summary.append(el('span',title,'device-title'));details.append(summary);return details;}
  function channelRows(parent,d,m){
    const templates=M.outputTemplates(d),section=el('section',undefined,'channels-section');section.append(el('h3',t('Ausgänge')));
    hint(section,t(d.tileMode==='grouped'?'Gesamtkachel: Alle Ausgänge werden in einem gemeinsamen HomeKit-Gerät mit gemeinsamer Raumzuordnung zusammengefasst.':'Einzelkacheln: Jeder aktivierte Ausgang erhält ein eigenes HomeKit-Gerät und kann einem eigenen Raum zugeordnet werden.')+' '+t('Messwerte gehören direkt zum jeweiligen Kanal; zusätzliche Watt-/kWh-Werte werden in kompatiblen Apps wie Eve gelesen.'));
    for(const c of d.channels||[]){
      const cap=templates.find(x=>x.component===c.component)||{},row=card(t('Kanal {number}',{number:c.component.split(':')[1]}),'channel-settings',true);
      const props={enabled:def('Kanal anzeigen','boolean',{default:true}),name:def('Kanalname'),type:schema.schema.properties.devices.items.properties.channels.items.properties.type};
      if(m.energy)props.showEnergy=def('Leistungs- und Energiewerte dieses Kanals anzeigen','boolean',{default:true,description:'W, kWh, V und A, soweit gemeldet. Temperatur wird separat eingestellt.'});
      if(c.type==='light'&&cap.dimmable){Object.assign(props,{minBrightness:def('Minimale Helligkeit (%)','number',{minimum:0,maximum:99,default:0}),maxBrightness:def('Maximale Helligkeit (%)','number',{minimum:1,maximum:100,default:100}),onBrightness:def('Einschalthelligkeit (%) – optional','number',{minimum:1,maximum:100,description:'Nur beim Wechsel von Aus auf Ein. Eine ausdrücklich gesetzte Dimmhelligkeit hat Vorrang. Leer: Helligkeit des Shellys beibehalten.'})});if(d.connection!=='cloud'&&m.generation==='rpc')props.transitionSeconds=def('Übergang beim Dimmen (Sekunden)','number',{minimum:0,maximum:60,default:0});}
      if(c.type==='light'&&cap.cct){props.minKelvin=def('Minimale Farbtemperatur (Kelvin)','integer',{minimum:2000,maximum:10000,default:2700});props.maxKelvin=def('Maximale Farbtemperatur (Kelvin)','integer',{minimum:2000,maximum:10000,default:6500});}
      fields(row,{properties:props,required:['type']},c,key=>{if(key==='type')render(d.id);});section.append(row);
    }
    if(!d.channels?.length)hint(section,m.meter?'Reines Messgerät: Messdienste werden aus den vorhandenen Kanal-/Phasenwerten gebildet.':'Dieses Modell hat keine konfigurierten Schaltausgänge.');parent.append(section);
  }
  function inputRows(parent,d,open){
    if(!d.inputs?.length)return;const group=card(t('Eingänge / i4 / Add-on'),'input-group',open);
    if (d.connection !== 'cloud' && d.inputs.some(input => input.enabled !== false && input.mode === 'button' && /^input:\d+$/.test(input.component))) {
      fields(group, {properties: {buttonTileMode: schema.schema.properties.devices.items.properties.buttonTileMode}}, d);
    }
    for(const input of d.inputs){
      const template=M.inputTemplates(d).find(x=>x.component===input.component)||{},addon=template.addon;
      const row=el('div',undefined,'row');row.append(el('h4',t(template.analog?'Add-on Analogeingang {number}':addon?'Add-on Eingang {number}':'Eingang {number}',{number:input.component.split(':')[1]})));
      const props={enabled:def('Eingang anzeigen','boolean',{default:false}),name:def('Kanalname'),mode:template.analog?def('Eingangsdarstellung','string',{enum:['analog'],enumNames:[t(template.unit==='V'?'Spannung (V)':'Analogwert (%)')]}):d.connection==='cloud'?def('Eingangsdarstellung','string',{enum:['state'],enumNames:['Zustand (Kontaktsensor)']}):{...schema.schema.properties.devices.items.properties.inputs.items.properties.mode,enum:['state','button'],enumNames:['Zustand (Kontaktsensor)','Tastendruck (Ereignis)']}};
      if(!template.analog&&input.mode!=='button')props.invert=def('Kontaktzustand umkehren','boolean',{default:false,description:'Tauscht Offen und Geschlossen nur im Plugin. Die Shelly-Konfiguration bleibt unverändert.'});
      fields(row,{properties:props,required:['mode']},input,key=>{if(key==='mode'&&input.mode!=='state')delete input.invert;if(key==='mode'||key==='enabled')render(d.id);});group.append(row);
    }parent.append(group);
  }
  function extensions(parent,d,m){
    const section=el('section',undefined,'extensions');section.append(el('h3',t('Erweiterungen')));
    for(const a of d.addons||[]){
      const row=card(a.type==='pro-sensor'?'Shelly Pro Sensor Add-on':a.type==='gen1-sensor'?'Gen1 Sensor Add-on':'Shelly Sensor Add-on','addon-settings',true);
      hint(row,'Das Add-on muss am Shelly bereits eingerichtet sein. Hier werden nur die Sensorwerte und Eingänge für HomeKit zugeordnet.');
      const props={temperature:def('Temperatur anzeigen','boolean',{default:true}),humidity:def('Luftfeuchte anzeigen','boolean',{default:true})};
      if(a.type!=='gen1-sensor')props.inputId=def('Add-on-Eingangsnummer','integer',{minimum:100,maximum:199,default:100,rebuildOnChange:true,description:'Nummer der bereits angelegten digitalen Eingangskomponente am Shelly.'});
      if(a.type==='pro-sensor')props.inputId2=def('Zweite Add-on-Eingangsnummer','integer',{minimum:100,maximum:199,default:101,rebuildOnChange:true});
      if(a.type!=='gen1-sensor')for(const suffix of ['',...(a.type==='pro-sensor'?['2']:[])]){
        props['analogType'+suffix]=def(suffix?'Zweiter Analogeingang':'Analogeingang','string',{enum:['none','percent','voltage'],enumNames:['Nicht verwenden','Analogwert (%)','Spannung (V)'],default:'none',rebuildOnChange:true});
        if(['percent','voltage'].includes(a['analogType'+suffix]))props['analogId'+suffix]=def(suffix?'Zweite Analog-Komponentennummer':'Analog-Komponentennummer','integer',{minimum:100,maximum:199,default:(a.type==='pro-sensor'?102:101)+(suffix?1:0),rebuildOnChange:true,description:'Komponentennummer am Shelly übernehmen: input für Prozentwerte, voltmeter für Spannung. Prozent- und Digitaleingänge benötigen unterschiedliche Nummern.'});
      }
      if(a.analogType&&a.analogType!=='none'||a.analogType2&&a.analogType2!=='none')hint(row,'Analoge Werte stehen im Status und als Scene-Bedingung zur Verfügung. Apple Home zeigt freie Analogwerte nicht an; kompatible HomeKit-Apps können sie auslesen.');
      fields(row,{properties:props},a,key=>{if(key.startsWith('inputId')||key.startsWith('analog')){M.sync(d,false,cfg.language);render(d.id);}});
      row.append(button('Add-on entfernen',()=>{d.addons=[];M.sync(d,false,cfg.language);render(d.id);changed();}));section.append(row);
    }
    const bdef=schema.schema.properties.devices.items.properties.bthome.items;
    for(const [index,b] of (d.bthome||[]).entries()){
      const row=card(b.name||'BLU / BTHome','bthome-settings',true);
      const props={...bdef.properties,sensorType:def('BTHome-Gerätetyp','string',{enum:['blu-ht','blu-motion','blu-motion-zb','blu-doorwindow','blu-button','ws90','bthome'],enumNames:['Shelly BLU H&T','Shelly BLU Motion','Shelly BLU Motion ZB','Shelly BLU Door/Window','Shelly BLU Button / Remote','Ecowitt WS90 Powered by Shelly',t('Weitere BTHome-Sensoren')],default:'bthome'})};
      if(d.connection==='cloud'||!['blu-button','bthome'].includes(b.sensorType||'bthome'))delete props.buttonIndices;
      if(b.sensorType==='ws90'){props.staleAfter={...props.staleAfter,default:120};hint(row,'Die Wetterstation muss auf diesem Shelly als BTHome-Gerät eingerichtet sein. Wind und Böen werden in km/h angezeigt.');hint(row,'Die WS90 sendet etwa alle 9 Sekunden. Standardmäßig gelten Messwerte nach 120 Sekunden als veraltet.');}
      if(b.sensorType==='blu-motion-zb')hint(row,'Der BLU Motion ZB meldet die Helligkeitsstufen Dunkel, Dämmerung und Hell. Es wird kein Lux-Wert übertragen.');
      fields(row,{properties:props,required:bdef.required},b,key=>{if(key==='sensorType'){if(b.sensorType==='ws90'){if(b.staleAfter===undefined||b.staleAfter===86400)b.staleAfter=120;delete b.buttonIndices;}render(d.id);}});row.append(button('Entfernen',()=>{d.bthome.splice(index,1);render(d.id);changed();}));section.append(row);
    }
    const actions=el('div',undefined,'extension-actions');
    if(m.addon)actions.append(button('Add-on hinzufügen',()=>{d.addons=[{type:m.addon,temperature:true,humidity:true,inputId:100,...(m.addon==='pro-sensor'?{inputId2:101}:{})}];M.sync(d,false,cfg.language);render(d.id);changed();},'+ '+t('Add-on hinzufügen'),!!d.addons?.length));
    if(m.bthome)actions.append(button('BLU / BTHome hinzufügen',()=>{d.bthome??=[];const used=new Set(d.bthome.map(b=>b.deviceComponent));let id=200;while(used.has('bthomedevice:'+id)&&id<299)id++;d.bthome.push({id:newId(),name:'',sensorType:'blu-ht',deviceComponent:'bthomedevice:'+id,staleAfter:86400});render(d.id);changed();},'+ '+t('BLU / BTHome hinzufügen')));
    section.append(actions);if(!m.addon&&!m.bthome)hint(section,'Für dieses Modell sind im Katalog keine unterstützten Erweiterungen freigegeben.');parent.append(section);
  }
  function virtualRows(parent,d,m){
    if(d.connection==='cloud'||(m?!m.virtual:d.generation==='gen1'))return;
    const section=el('section',undefined,'virtual-section');section.append(el('h3',t('Virtuelle Komponenten')));
    hint(section,'Nur bereits am Shelly angelegte Boolean- und Button-Komponenten. Keine Komponenten oder Skripte werden angelegt. Jede Zuordnung erhält ein eigenes HomeKit-Gerät. Firmware-Unterstützung erforderlich.');
    for(const [index,v] of (d.virtualComponents||[]).entries()){
      const row=card(v.name||v.component,'virtual-settings',true),editor={kind:v.component.split(':')[0],cid:Number(v.component.split(':')[1])};
      fields(row,{properties:{kind:def('Komponententyp','string',{enum:['boolean','button'],enumNames:['Boolean (Ein/Aus)','Button (Taster)']}),cid:def('Virtuelle Komponenten-ID','integer',{minimum:200,maximum:299,rebuildOnChange:true})},required:['kind','cid']},editor,key=>{v.component=editor.kind+':'+(editor.cid??'');if(key==='kind'){v.mode=editor.kind==='boolean'?'switch':'trigger';render(d.id);}});
      const props={name:def('Name in Apple Home'),enabled:def('Komponente anzeigen','boolean',{default:true})};
      if(editor.kind==='button'){props.mode=def('Verwendung','string',{enum:['trigger','events'],enumNames:['Aus HomeKit auslösen','Tastendrücke für HomeKit-Szenen empfangen'],description:'Auslösen: eigene Schaltkachel, die nach dem Tastendruck zurückspringt. Empfangen: Szenentaster für Einfach-, Doppel- und Langdruck.'});if(v.mode==='trigger')props.event=schema.schema.properties.devices.items.properties.virtualComponents.items.properties.event;}
      fields(row,{properties:props,required:['name',...(editor.kind==='button'?['mode']:[])]},v,key=>{if(key==='mode')render(d.id);});
      row.append(button('Virtuelle Komponente entfernen',()=>{d.virtualComponents.splice(index,1);render(d.id);changed();}));section.append(row);
    }
    section.append(button('Virtuelle Komponente hinzufügen',()=>{d.virtualComponents??=[];const used=new Set(d.virtualComponents.map(v=>v.component));let id=200;while(used.has('boolean:'+id)&&id<299)id++;d.virtualComponents.push({component:'boolean:'+id,name:'',mode:'switch',enabled:true});render(d.id);changed();},'+ '+t('Virtuelle Komponente hinzufügen')));parent.append(section);
  }
  function setView(next){view=next;for(const id of ['settings','add-device','order-hint','save-hint','intro'])$(id).hidden=view!=='settings';$('overview').hidden=view!=='overview';$('show-settings').classList.toggle('active-tab',view==='settings');$('show-overview').classList.toggle('active-tab',view==='overview');$('show-settings').setAttribute('aria-pressed',String(view==='settings'));$('show-overview').setAttribute('aria-pressed',String(view==='overview'));$('page-title').textContent=view==='overview'?t('Statusübersicht'):t('Geräteübersicht');renderOverview();}
  function renderOverview(){
    if(!$('overview')||!cfg)return;const root=$('overview');root.replaceChildren();
    const legend=el('div',undefined,'overview-legend');for(const [state,label] of [['active','Ein / Aktiv'],['inactive','Aus / Inaktiv'],['unknown','Unbekannt']]){const item=el('span'),dot=el('i',undefined,'channel-lamp');dot.dataset.state=state;dot.setAttribute('aria-hidden','true');item.append(dot,document.createTextNode(t(label)));legend.append(item);}root.append(legend);
    const nf=new Intl.NumberFormat(locale(),{maximumFractionDigits:3});
    const metric=(parent,value,label,unit)=>{const item=el('span',undefined,'channel-metric');label=t(label);if(typeof value==='string')value=t(value);item.title=label;item.append(el('span',(typeof value==='number'?nf.format(value):value)+(unit?' '+unit:''),'metric-value'),el('span',label,'metric-label'));parent.append(item);};
    for(const d of cfg.devices||[]){
      const data=statusData?.devices?.find(r=>r.target===window.ShellyStatus.target(d)),state=window.ShellyStatus.state(statusData,d),online=state==='online',card=el('article',undefined,'overview-device');
      const header=el('div',undefined,'overview-device-header'),identity=el('div'),heading=el('h2',d.name||d.id),meta=el('p',t(M.get(d.modelId)?.label||'Shelly')+' · '+t(d.connection==='cloud'?'Cloud':'Lokal')+' · ID: '+d.id,'overview-device-meta'),badge=el('span',t(online?'Online':state==='offline'?'Offline':'Unbekannt'),'overview-status');badge.dataset.state=state;identity.append(heading,meta);header.append(identity,badge);card.append(header);
      const rows=window.ShellyOverview.rows(d,data,online);
      let sensorGroup;
      for(const r of rows){
        if(r.sensorId&&sensorGroup!==r.sensorId){sensorGroup=r.sensorId;const group=el('div',undefined,'bthome-group-heading');group.dataset.sensorId=r.sensorId;group.append(el('strong',(r.sensorName||r.sensorId)+' · ID: '+r.sensorId),el('span',r.deviceComponent));card.append(group);}
        const signal=window.ShellyOverview.signal(r,online);signal.label=t(signal.label);const line=el('div',undefined,'channel-line'),dot=el('span',undefined,'channel-lamp');line.dataset.component=r.component;line.dataset.kind=r.kind;dot.dataset.state=signal.state;dot.setAttribute('role','img');dot.setAttribute('aria-label',(r.name||r.component)+': '+signal.label);dot.title=signal.label;
        const weatherKey=window.ShellyOverview.weatherMetric(r),weather=window.ShellyOverview.weather[weatherKey],generated=r.name===r.component||!r.name;
        const title=el('div',undefined,'channel-identity'),rowTitle=r.type==='lightLevel'&&generated?t('Helligkeitsstufe')+' · '+r.component:weather&&generated?t(weather[0])+' · '+r.component:r.type==='unavailable'&&generated?t('Keine aktuellen Sensordaten')+' · '+r.component:window.ShellyOverview.title(r);title.append(el('strong',rowTitle));const number=r.component.split(':')[1],kind=r.kind==='output'?t('Ausgang {number}',{number}):r.kind==='input'?t('Eingang {number}',{number}):r.kind==='meter'?r.component:t('Sensor');title.append(el('span',r.kind==='sensor'?t(/^bthomesensor:/.test(r.component)?'BTHome-Sensor':'Sensor'):signal.label+' · '+kind,'channel-state'));
        const values=el('div',undefined,'channel-metrics'),v=online&&!r.fault?r.values||{}:{};
        if(r.type==='lightLevel')metric(values,signal.label,'Helligkeitsstufe','');
        else if(r.sensorId&&(r.fault||r.type==='button'))metric(values,r.fault?'Unbekannt':'Ereignissensor',weather?weather[0]:'Status','');
        if(r.kind==='sensor'&&([0,1].includes(v.ContactSensorState)||typeof v.MotionDetected==='boolean'))metric(values,signal.label,'Zustand','');
        if(typeof v.RainDetected==='boolean')metric(values,signal.label,'Regenstatus','');
        for(const [key,[label,unit]]of Object.entries(window.ShellyOverview.weather))if(key!=='RainDetected'&&Number.isFinite(v[key]))metric(values,v[key],label,unit);
        if(Number.isFinite(v.Brightness))metric(values,v.Brightness,'Helligkeit','%');
        if(Number.isFinite(v.AnalogValue))metric(values,v.AnalogValue,'Analogwert',r.unit==='V'?'V':'%');
        for(const [key,label,unit] of [['CurrentTemperature','Temperatur','°C'],['TargetTemperature','Sollwert','°C'],['CurrentRelativeHumidity','Luftfeuchte','%'],['CurrentAmbientLightLevel','Helligkeit','lux'],['BatteryLevel','Batterie','%']])if(Number.isFinite(v[key])&&!(r.type==='lightLevel'&&key==='CurrentAmbientLightLevel'))metric(values,v[key],label,unit);
        if([0,1,2].includes(v.TargetHeatingCoolingState))values.append(el('span',t(['Aus','Heizen','Kühlen'][v.TargetHeatingCoolingState]),'channel-mode'));
        for(const m of r.measurements)for(const [key,label,unit] of [['Power','Leistung','W'],['Energy','Verbrauch','kWh'],['Voltage','Spannung','V'],['Current','Strom','A'],['ReturnedEnergy','Einspeisung','kWh'],['Frequency','Frequenz','Hz'],['PowerFactor','Leistungsfaktor',''],['ApparentPower','Scheinleistung','VA'],['ReactivePower','Blindleistung','var']])if(Number.isFinite(m.values?.[key]))metric(values,m.values[key],label,unit);
        line.append(dot,title,values);card.append(line);
      }
      if(!rows.length)hint(card,online?'Keine Status- oder Leistungswerte gemeldet.':'Keine aktuellen Daten verfügbar.');
      if(Number.isFinite(data?.checkedAt))card.append(el('p',t('Letzte Abfrage: {time}',{time:new Date(data.checkedAt).toLocaleTimeString(locale())}),'overview-updated'));
      root.append(card);
    }
    if(!cfg.devices?.length)hint(root,'Noch keine Shellys eingerichtet.');
  }
  $('show-overview').addEventListener('click',()=>setView('overview'));$('show-settings').addEventListener('click',()=>setView('settings'));
  function render(openId){
    const openIds=new Set([...$('settings').querySelectorAll('details.device-settings[open]')].map(e=>e.dataset.device)),generalOpen=$('settings').querySelector('.general-settings')?.open||false;
    const openInputs = new Set([...$('settings').querySelectorAll('details.input-group[open]')].map(group => group.closest('.device-settings')?.dataset.device));
    document.documentElement.lang=cfg.language||'de';$('settings').replaceChildren();$('page-title').textContent=t('Geräteübersicht');
    $('intro').textContent=t("Jedes Gerät ist einzeln ausklappbar. Das gewählte Shelly-Modell bestimmt die Kanäle und Eingabefelder. Änderungen unten mit dem Homebridge-Speichern-Knopf übernehmen. Keine Discovery.");
    $('order-hint').textContent=t("Reihenfolge mit den Pfeilen ändern oder am Griff ziehen. Anschließend mit Save dauerhaft speichern.");
    $('save-hint').textContent=t("Benutzer und Anmeldung verwaltet Homebridge. Speichern und Homebridge neu starten; dauerhafte IDs beibehalten.");
    if(!homebridge.zepraSharedSettings){const general=card(t('Allgemeine Einstellungen'),'general-settings',generalOpen);fields(general,schema.schema,cfg);$('settings').append(general);}
    for(const [index,d] of (cfg.devices||[]).entries()){
      if(d.modelId==='wall-xl'){delete d.wallTemperature;delete d.wallHumidity;}
      const m=M.get(d.modelId),details=card(d.id||t('Neue ID'),'device-settings',d.id===openId||openIds.has(d.id));details.dataset.device=d.id||'';details.shellyDevice=d;
      const summary=details.querySelector('summary'),title=summary.querySelector('.device-title'),tools=el('div',undefined,'sort-controls');
      const connections=homebridge.zepraSharedSettings?parent.ZepraConnections:undefined;
      const move=offset=>{[cfg.devices[index+offset],cfg.devices[index]]=[d,cfg.devices[index+offset]];render(d.id);changed();};
      const updateTransport=connections?.transportBadge(tools,d,cfg.language);
      if(connections)summary.classList.add('with-connection-indicators');
      else{
        const lamp=el('span',undefined,'connection-status');
        lamp.setAttribute('role','img');
        tools.append(lamp);
      }
      tools.append(button('Nach oben',()=>move(-1),'↑',index===0),button('Nach unten',()=>move(1),'↓',index===cfg.devices.length-1));
      const drag=el('span','⠿','drag-device');drag.setAttribute('role','button');drag.tabIndex=0;drag.title=t('Zum Sortieren ziehen');drag.setAttribute('aria-label',t('Zum Sortieren ziehen'));drag.draggable=false;drag.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();dragState={device:d,startX:e.clientX,startY:e.clientY,moved:false,target:null};drag.setPointerCapture(e.pointerId);});drag.addEventListener('pointermove',e=>{if(dragState?.device!==d)return;dragState.moved ||= Math.hypot(e.clientX-dragState.startX,e.clientY-dragState.startY)>8;if(!dragState.moved)return;details.classList.add('dragging');const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.device-settings');dragState.target?.classList.remove('drop-target');dragState.target=target&&target!==details?target:null;dragState.target?.classList.add('drop-target');});const finishDrag=e=>{if(dragState?.device!==d)return;const moving=dragState.device,target=dragState.target?.shellyDevice,moved=dragState.moved;dragState.target?.classList.remove('drop-target');details.classList.remove('dragging');dragState=null;if(drag.hasPointerCapture(e.pointerId))drag.releasePointerCapture(e.pointerId);if(e.type==='pointercancel'||!moved||!target||target===moving)return;const from=cfg.devices.indexOf(moving),to=cfg.devices.indexOf(target);if(from<0||to<0)return;cfg.devices.splice(from,1);cfg.devices.splice(to,0,moving);render(moving.id);changed();};drag.addEventListener('pointerup',finishDrag);drag.addEventListener('pointercancel',finishDrag);drag.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});drag.addEventListener('dragstart',e=>{dragged=d;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',d.id);details.classList.add('dragging');});drag.addEventListener('dragend',()=>{dragged=null;details.classList.remove('dragging');});tools.append(drag);
      tools.append(button('Kopieren',()=>{const copy=structuredClone(d);copy.id=newId();copy.host='';copy.shellyDeviceId='';copy.cloudDeviceId='';copy.bthome=[];copy.virtualComponents=[];copy.rebootEnabled=false;for(const key of ['transport','matterEndpoint','matterComponent','matterLiftOnly'])delete copy[key];cfg.devices.splice(index+1,0,copy);render(copy.id);changed();},'⧉'));summary.append(tools);
      details.addEventListener('dragover',e=>{if(dragged&&dragged!==d){e.preventDefault();details.classList.add('drop-target');}});details.addEventListener('dragleave',()=>details.classList.remove('drop-target'));
      details.addEventListener('drop',e=>{e.preventDefault();if(!dragged||dragged===d)return;const from=cfg.devices.indexOf(dragged),to=cfg.devices.indexOf(d),moving=dragged;cfg.devices.splice(from,1);cfg.devices.splice(to,0,moving);dragged=null;render(moving.id);changed();});
      const basic=schema.schema.properties.devices.items.properties;
      const modelGroups=M.grouped(d.modelId,d.connection).flatMap(g=>g.groups?g.groups.map(sub=>({labels:[g.label,sub.label],models:sub.models})):[{labels:[g.label],models:g.models}]);
      const props={id:basic.id,modelId:def('Gerätemodell','string',{enumGroups:modelGroups,enum:['',...M.selectable(d.modelId,d.connection).map(m=>m.id)],enumNames:[d.modelId===undefined?'Bestehende manuelle Konfiguration':t('Bitte Modell auswählen'),...M.selectable(d.modelId,d.connection).map(m=>m.label)],description:'Die Modellauswahl erzeugt die passenden Kanalvorlagen. Bei einem Modellwechsel werden Kanal- und Erweiterungseinstellungen neu angelegt; die dauerhafte Geräte-ID bleibt erhalten.'}),name:basic.name,homekitEnabled:basic.homekitEnabled,connection:basic.connection,...(d.connection==='cloud'?{cloudDeviceId:basic.cloudDeviceId,cloudServer:basic.cloudServer,cloudKey:basic.cloudKey}:{host:basic.host,shellyDeviceId:basic.shellyDeviceId,password:basic.password})};
      if(d.connection!=='cloud'&&(m?.generation==='gen1'||d.modelId===undefined))props.username=basic.username;
      if(d.modelId===undefined)props.generation=basic.generation;
      if((d.channels?.length||0)>1)props.tileMode=def('HomeKit-Kacheln','string',{enum:['separate','grouped'],enumNames:['Einzelkacheln','Gesamtkachel'],default:'separate',description:'Einzelkacheln: eigener Raum pro Ausgang möglich. Gesamtkachel: gemeinsames Gerät mit allen Kanälen in einem Raum. Nach einem Wechsel speichern und Homebridge neu starten; betroffene Kacheln, Räume und Szenen prüfen.'});
      if(d.connection!=='cloud')props.rebootEnabled=basic.rebootEnabled;if(d.connection!=='cloud'&&d.rebootEnabled===true)props.rebootTime=basic.rebootTime;
      if(m?.profiles)props.profileId=def('Lichtprofil am Shelly','string',{enum:m.profiles.map(p=>p.id),enumNames:m.profiles.map(p=>p.label),default:m.profiles[0].id,description:'Muss dem bereits am Shelly eingestellten Profil entsprechen. Das Plugin ändert das Geräteprofil nicht.'});
      const body=el('div',undefined,'device-body');details.append(body);
      connections?.fieldset(body,d,'devices',m,cfg.language,()=>{
        updateTransport();
        changed();
      });
      fields(body,{properties:props,required:['id','name',...(d.connection==='cloud'?['cloudDeviceId','cloudServer','cloudKey']:['host','shellyDeviceId']),...(d.modelId!==undefined?['modelId']:[])]},d,(key,value)=>{
        if(key==='id'){title.textContent=value||t('Neue ID');details.dataset.device=value;}
        if(key==='connection'){if(value==='cloud'){d.thermostat=false;d.rebootEnabled=false;for(const v of d.virtualComponents||[])v.enabled=false;for(const i of d.inputs||[])if(i.mode==='button'){i.enabled=false;i.mode='state';}for(const b of d.bthome||[])delete b.buttonIndices;for(const k of ['transport','matterEndpoint','matterComponent','matterLiftOnly'])delete d[k];}render(d.id);}
        if(key==='modelId'){M.select(d,value,cfg.language);render(d.id);}
        if(key==='profileId'){M.sync(d,true,cfg.language);render(d.id);}
        if(key==='tileMode'||key==='rebootEnabled')render(d.id);
      });
      if(d.connection==='cloud')hint(body,'Cloud: gemeinsame Begrenzung auf eine Anfrage pro Sekunde. Sensoren benötigen passende Daten im Cloudstatus. Thermostatsteuerung, Neustart, virtuelle Komponenten und Echtzeit-Tastendrücke sind nur lokal verfügbar. Bei Cloud-offline werden gespeicherte Daten nicht als aktuelle Messwerte angezeigt.');
      if(m){if(m.note)hint(body,m.note);const options={};if(m.energy)options.energy=basic.energy;if(/^wall(?:-x2|-xl)?$/.test(d.modelId||'')){if(d.connection!=='cloud')options.thermostat=basic.thermostat;options.wallIlluminance=basic.wallIlluminance;if(d.modelId!=='wall-xl'){options.wallTemperature=basic.wallTemperature;options.wallHumidity=basic.wallHumidity;}options.wallMotion=basic.wallMotion;}if(Object.keys(options).length)fields(body,{properties:options},d);channelRows(body,d,m);inputRows(body,d,openInputs.has(d.id));extensions(body,d,m);}
      else if(d.modelId===undefined){hint(body,'Bestehende manuelle Konfiguration bleibt unverändert nutzbar. Ein Modellwechsel ersetzt die Kanalvorlage; vorher Einstellungen prüfen.');fields(body,{properties:{channels:basic.channels,inputs:basic.inputs,bthome:basic.bthome,energy:basic.energy}},d);}
      if(m?.energy||d.energy===true){const power=card(t('Leistungsdaten'),'power-settings');hint(power,'Anzeige im Plugin, unabhängig von den HomeKit-Messwert-Häkchen. Je Kanal bzw. Phase, soweit vom Gerät gemeldet.');power.append(el('div',undefined,'power-values'));body.append(power);}
      virtualRows(body,d,m);
      body.append(button('Gerät entfernen',()=>{cfg.devices.splice(index,1);render();changed();}));$('settings').append(details);
    }
    $('show-settings').textContent=t('Geräte');$('show-overview').textContent=t('Statusübersicht');document.querySelector('.eyebrow').firstChild.textContent=t('Andere Shelly-Geräte').toLocaleUpperCase(locale())+' ';document.querySelector('nav').setAttribute('aria-label',t('Ansichten'));$('add-device').textContent=t('Neuer Shelly');paintStatus();setView(view);
  }
  $('settings').addEventListener('submit',e=>e.preventDefault());$('add-device').addEventListener('click',()=>{const d={id:newId(),modelId:'',name:'',host:'',shellyDeviceId:'',channels:[],inputs:[],bthome:[],addons:[]};cfg.devices??=[];cfg.devices.push(d);render(d.id);changed();});
  (async()=>{try{[blocks,schema]=await Promise.all([homebridge.getPluginConfig(),homebridge.getPluginConfigSchema()]);cfg=blocks.find(b=>b.platform==='ShellyUniversal');if(!cfg){cfg={platform:'ShellyUniversal',name:'Shelly Universal',language:'de',pollInterval:10,devices:[]};blocks.push(cfg);}for(const device of cfg.devices||[])M.normalizeChannelNames(device,cfg.language);render();changed();refreshStatus();}catch{$('message').textContent=t('Konfiguration konnte nicht geladen werden.');homebridge.disableSaveButton();}})();
})();
