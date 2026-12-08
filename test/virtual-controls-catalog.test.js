'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const V = require('../homebridge-ui/public/virtual-controls-model');

const TYPE_IDS = ['switch', 'button', 'outlet', 'light', 'dimmer', 'color-light', 'white-light',
  'cover', 'slats', 'window', 'door', 'garage', 'lock', 'security', 'fan', 'air-purifier',
  'thermostat', 'heater-cooler', 'humidifier', 'valve', 'irrigation', 'faucet', 'television', 'speaker'];
const scenes = [{ id: 'scene-a', name: 'A' }, { id: 'scene-b', name: 'B' }];
const control = (type = 'switch', id = 'channel', patch = {}) => ({ ...V.defaultControl(type, id, id), ...patch });
const accessory = (controls = [control()], id = 'panel') => ({ id, name: id, controls });
const config = (...accessories) => ({ scenes, virtualControls: accessories.length ? accessories : [accessory()] });
const clone = value => structuredClone(value);
const binding = (property = 'On', value = true, extra = {}) => ({ property, value, sceneId: 'scene-a', ...extra });
const virtualRef = (component, metric, deviceId = 'panel') => ({ area: 'virtual', deviceId, component, metric });
const fullyEnabled = type => control(type.id, type.id, {
  features: [...new Set([...type.inputs, ...type.feedback].filter(field => field.optional).map(field => field.key))],
  ...(type.id === 'television' ? { options: { inputs: [{ id: 1, name: 'First' }, { id: 20, name: 'Last' }] } } : {}),
});

function valueFitsHap(characteristic, value) {
  const props = characteristic.props;
  if (props.format === 'bool') return typeof value === 'boolean';
  if (props.format === 'string') return typeof value === 'string';
  if (!Number.isFinite(value)) return false;
  if (props.validValues && !props.validValues.includes(value)) return false;
  return (props.minValue === undefined || value >= props.minValue) &&
    (props.maxValue === undefined || value <= props.maxValue);
}

test('catalogue is an explicit 24-profile allowlist with coherent classes, IDs and exposure roles', () => {
  assert.equal(V.catalogue.length, 24);
  assert.deepEqual(V.catalogue.map(type => type.id).sort(), [...TYPE_IDS].sort());
  assert.equal(new Set(V.catalogue.map(type => type.id)).size, 24);
  for (const type of V.catalogue) {
    assert.equal(V.getType(type.id), type);
    assert.ok(type.label && type.group && type.service && type.category);
    const fields = V.fields(fullyEnabled(type));
    assert.equal(new Set(fields.map(field => field.key)).size, fields.length, type.id);
    assert.ok(fields.every(field => ['boolean', 'number', 'enum'].includes(field.kind)), type.id);
  }
  assert.equal(V.getType('television').external, true);
  assert.equal(V.getType('speaker').experimental, true);
  assert.equal(V.getType('slats').experimental, true);
  assert.equal(V.getType('slats').service, 'Slats');
  assert.equal(V.getType('button').service, 'Switch');
  assert.equal(V.getType('button').momentary, true);
});

for (const version of [1, 2]) {
  const apiModule = version === 1 ? 'homebridge/lib/api'
    : path.join(path.dirname(require.resolve('homebridge-v2')), 'api.js');
  const { HomebridgeAPI } = require(apiModule);
  const api = new HomebridgeAPI(), { Service: S, Characteristic: C } = api.hap;
  for (const type of V.catalogue) test('Homebridge ' + version + ' native service contract: ' + type.id, () => {
    assert.equal(typeof S[type.service], 'function', type.service);
    assert.equal(typeof api.hap.Categories[type.category], 'number', type.category);
    const service = new S[type.service]('Audit', 'persistent-channel');
    const speaker = type.id === 'television' ? new S.TelevisionSpeaker('Audio', 'persistent-audio') : null;
    const services = new Map([[type.service, service], ...(speaker ? [['TelevisionSpeaker', speaker]] : [])]);
    const supported = target => new Map([...target.characteristics, ...target.optionalCharacteristics].map(ch => [ch.UUID, ch]));
    const route = field => type.id === 'television' && ['Mute', 'Volume', 'VolumeSelector'].includes(field.key)
      ? 'TelevisionSpeaker' : type.service;
    const enabled = fullyEnabled(type), inputs = V.inputFields(enabled), feedback = V.feedbackFields(enabled);
    for (const field of [...inputs, ...feedback]) {
      assert.equal(typeof C[field.key], 'function', type.id + '.' + field.key);
      const owner = route(field);
      if (field.service !== undefined) assert.equal(field.service, owner, 'explicit companion metadata');
      const actual = supported(services.get(owner)).get(C[field.key].UUID);
      assert.ok(actual, owner + ' does not declare ' + field.key);
      assert.equal(field.feedback === true, feedback.includes(field));
      assert.ok(actual.props.perms.includes(field.feedback ? 'pr' : 'pw'), type.id + '.' + field.key + ' permission');
      if (field.feedback) {
        assert.equal(actual.props.perms.includes('pw'), false, 'feedback must be read-only in HomeKit');
        assert.equal(field.initial, undefined, 'unknown feedback must not acquire a healthy initial value');
      } else {
        assert.equal(field.writeOnly === true, !actual.props.perms.includes('pr'), type.id + '.' + field.key + ' read/write role');
        assert.ok(V.validValue(field, field.initial), type.id + '.' + field.key + ' valid initial input');
        assert.ok(valueFitsHap(actual, field.initial), type.id + '.' + field.key + ' initial input matches HAP');
      }
      if (field.kind === 'boolean') assert.equal(actual.props.format, 'bool');
      else if (field.kind === 'enum') {
        assert.ok(field.options.length > 0);
        assert.equal(new Set(field.options.map(option => option.value)).size, field.options.length);
        for (const option of field.options) assert.ok(valueFitsHap(actual, option.value), type.id + '.' + field.key + ' enum ' + option.value);
      } else {
        assert.ok(Number.isFinite(field.min) && Number.isFinite(field.max) && field.min <= field.max);
        assert.ok(valueFitsHap(actual, field.min), type.id + '.' + field.key + ' minimum');
        assert.ok(valueFitsHap(actual, field.max), type.id + '.' + field.key + ' maximum');
      }
    }
    for (const [key, value] of Object.entries(type.fixed ?? {})) {
      assert.equal(typeof C[key], 'function');
      const actual = supported(service).get(C[key].UUID);
      assert.ok(actual, type.service + '.' + key);
      assert.ok(valueFitsHap(actual, value), type.id + '.' + key + ' fixed value');
    }
    // Both names are adapter metadata, never freely bound Scene inputs.
    for (const [serviceName, instance] of services) {
      const declared = new Set([...inputs, ...feedback].filter(field => route(field) === serviceName).map(field => C[field.key].UUID));
      if (serviceName === type.service) for (const key of Object.keys(type.fixed ?? {})) declared.add(C[key].UUID);
      for (const required of instance.characteristics) {
        if ([C.Name.UUID, C.ConfiguredName.UUID].includes(required.UUID)) continue;
        assert.ok(declared.has(required.UUID), serviceName + ' mandatory ' + required.displayName + ' is missing');
      }
    }
  });

  test('Homebridge ' + version + ' multi-switches have independent stable subtypes; programmable events are not native writable buttons', () => {
    const item = new api.platformAccessory('Panel', api.hap.uuid.generate('virtual-controls-catalog-panel'));
    for (const id of ['one', 'two', 'three']) item.addService(new S.Switch('Control ' + id, 'control:' + id));
    assert.equal(item.services.length, 4, 'three switches plus accessory information');
    assert.equal(item.getServiceById(S.Switch, 'control:two').displayName, 'Control two');
    const event = new C.ProgrammableSwitchEvent();
    assert.equal(event.props.perms.includes('pw'), false);
    assert.deepEqual(event.props.validValues, [0, 1, 2]);
    assert.equal(V.catalogue.some(type => type.service === 'StatelessProgrammableSwitch'), false);
  });
}

test('typed domains preserve negative angles, Celsius, hue, mired and seconds without percentage coercion', () => {
  const cases = [
    ['cover', 'TargetPosition', 0, 100, true],
    ['cover', 'TargetHorizontalTiltAngle', -90, 90, false],
    ['slats', 'TargetTiltAngle', -90, 90, false],
    ['thermostat', 'TargetTemperature', 10, 38, false],
    ['color-light', 'Hue', 0, 360, false],
    ['white-light', 'ColorTemperature', 140, 500, false],
    ['valve', 'SetDuration', 0, 3600, false],
  ];
  for (const [typeId, key, min, max, percent] of cases) {
    const field = V.getField(fullyEnabled(V.getType(typeId)), key);
    assert.equal(field.min, min); assert.equal(field.max, max); assert.equal(field.percent === true, percent);
    assert.equal(V.validValue(field, min), true); assert.equal(V.validValue(field, max), true);
    for (const bad of [min - 1, max + 1, String(min), null, undefined, false, NaN, Infinity, {}, []]) {
      assert.equal(V.validValue(field, bad), false, typeId + '.' + key + ' ' + String(bad));
    }
  }
  const temperature = V.getField(control('thermostat'), 'TargetTemperature');
  assert.equal(V.validValue(temperature, 21.5), true); assert.equal(V.validValue(temperature, 21.55), false);
  const active = V.getField(control('fan'), 'Active');
  assert.equal(V.validValue(active, 0), true); assert.equal(V.validValue(active, false), false);
});

test('security alarm is feedback state 4 and can never be selected as target state 4', () => {
  const security = control('security'), target = V.getField(security, 'SecuritySystemTargetState');
  const current = V.getField(security, 'SecuritySystemCurrentState');
  assert.deepEqual(target.options.map(option => option.value), [0, 1, 2, 3]);
  assert.deepEqual(current.options.map(option => option.value), [0, 1, 2, 3, 4]);
  assert.equal(V.validValue(target, 4), false); assert.equal(V.validValue(current, 4), true);
  assert.throws(() => V.validate(config(accessory([control('security', 'alarm', { bindings: [binding('SecuritySystemTargetState', 4)] })]))));
});

test('existing configuration remains valid without virtual controls and every catalog profile has a valid default', () => {
  assert.deepEqual(V.validate({ scenes }), []);
  for (const type of V.catalogue) assert.doesNotThrow(() => V.validate(config(accessory([fullyEnabled(type)], type.id))), type.id);
  assert.equal(V.validate(config(accessory([control('switch', 'one'), control('button', 'two')]))).length, 1);
});

test('accessory and channel bounds are explicit, with IDs unique in their actual namespace', () => {
  assert.equal(V.MAX_ACCESSORIES, 50); assert.equal(V.MAX_CONTROLS, 16); assert.equal(V.MAX_BINDINGS, 64);
  const panels = Array.from({ length: 50 }, (_, i) => accessory([control()], 'panel-' + i));
  assert.doesNotThrow(() => V.validate(config(...panels)));
  assert.throws(() => V.validate(config(...panels, accessory([control()], 'overflow'))));
  const channels = Array.from({ length: 16 }, (_, i) => control('switch', 'channel-' + i));
  assert.doesNotThrow(() => V.validate(config(accessory(channels))));
  assert.throws(() => V.validate(config(accessory([...channels, control('switch', 'extra')]))));
  assert.throws(() => V.validate(config(accessory([]))));
  assert.throws(() => V.validate(config(accessory(), accessory())));
  assert.throws(() => V.validate(config(accessory([control(), control()]))));
  for (const id of ['', ' leading', 'trailing ', '__proto__', 'constructor', 'prototype', 'bad\nline', 'x'.repeat(129)]) {
    assert.equal(V.validId(id), false, id);
    assert.throws(() => V.validate(config(accessory([control('switch', id)]))));
  }
});

test('optional fields require explicit feature selection and permit only service-declared optional functions', () => {
  const c = control('cover');
  assert.equal(V.getField(c, 'TargetVerticalTiltAngle'), undefined);
  assert.equal(V.getField(c, 'CurrentVerticalTiltAngle'), undefined);
  c.features = ['TargetVerticalTiltAngle'];
  assert.ok(V.getField(c, 'TargetVerticalTiltAngle')); assert.ok(V.getField(c, 'CurrentVerticalTiltAngle'));
  for (const features of [['CurrentTemperature'], ['TargetVerticalTiltAngle', 'TargetVerticalTiltAngle'], ['RemoteKey'], 'TargetVerticalTiltAngle']) {
    assert.throws(() => V.validate(config(accessory([control('cover', 'bad', { features })]))));
  }
});

test('bindings require existing scenes, writable inputs, valid typed values and no overlapping event routes', () => {
  const good = config(accessory([control('switch', 'one', { bindings: [binding('On', true), binding('On', false, { sceneId: 'scene-b' })] })]));
  assert.doesNotThrow(() => V.validate(good));
  for (const patch of [binding('On', true, { sceneId: 'missing' }), binding('On', 1), binding('CurrentPosition', 25), binding('RemoteKey', 8)]) {
    assert.throws(() => V.validate(config(accessory([control('switch', 'bad', { bindings: [patch] })]))));
  }
  assert.throws(() => V.validate(config(accessory([control('switch', 'bad', { bindings: [binding(), binding()] })]))));
  assert.throws(() => V.validate(config(accessory([control('switch', 'bad', { bindings: [{ property: 'On', sceneId: 'scene-a' }, binding()] })]))));
  assert.doesNotThrow(() => V.validate(config(accessory([control('button', 'press', { bindings: [binding()] })]))));
  for (const value of [false, undefined]) {
    const b = { property: 'On', sceneId: 'scene-a', ...(value === undefined ? {} : { value }) };
    assert.throws(() => V.validate(config(accessory([control('button', 'bad', { bindings: [b] })]))));
  }
  const many = Array.from({ length: 64 }, (_, value) => binding('Saturation', value));
  assert.doesNotThrow(() => V.validate(config(accessory([control('color-light', 'many', { bindings: many })]))));
  assert.throws(() => V.validate(config(accessory([control('color-light', 'many', { bindings: [...many, binding('Saturation', 64)] })]))));
});

test('passing a value is explicit and allowed only for a catalogued percentage input', () => {
  assert.doesNotThrow(() => V.validate(config(accessory([control('dimmer', 'slider', { bindings: [{ property: 'Brightness', sceneId: 'scene-a', passValue: true }] })]))));
  for (const [typeId, property, value] of [['switch', 'On', true], ['fan', 'Active', 1], ['color-light', 'Hue', 360], ['thermostat', 'TargetTemperature', 21], ['slats', 'TargetTiltAngle', -90], ['white-light', 'ColorTemperature', 250]]) {
    assert.throws(() => V.validate(config(accessory([control(typeId, 'bad', { bindings: [binding(property, value, { passValue: true })] })]))));
  }
  assert.throws(() => V.validate(config(accessory([control('dimmer', 'bad', { bindings: [{ property: 'Brightness', sceneId: 'scene-a', passValue: 'true' }] })]))));
});

test('initial values belong only to non-transient writable inputs, never feedback or pending commands', () => {
  assert.doesNotThrow(() => V.validate(config(accessory([control('cover', 'c', { initialValues: { TargetPosition: 0 } })]))));
  for (const initialValues of [{ CurrentPosition: 25 }, { HoldPosition: true }, { TargetPosition: '25' }, { TargetPosition: -1 }, null, []]) {
    assert.throws(() => V.validate(config(accessory([control('cover', 'bad', { features: ['HoldPosition'], initialValues })]))));
  }
  assert.throws(() => V.validate(config(accessory([control('television', 'tv', { initialValues: { RemoteKey: 8 } })]))));
});

test('television has one external accessory and a bounded named identifier menu instead of arbitrary services', () => {
  const tv = control('television', 'tv', { options: { inputs: [{ id: 1, name: 'One' }, { id: 20, name: 'Twenty' }] } });
  assert.doesNotThrow(() => V.validate(config(accessory([tv]))));
  assert.deepEqual(V.inputFields(tv).find(field => field.key === 'ActiveIdentifier').options.map(item => item.value), [1, 20]);
  assert.equal(V.validValue(V.getField(tv, 'ActiveIdentifier'), 2), false);
  assert.throws(() => V.validate(config(accessory([tv, control('switch', 'other')]))));
  for (const inputs of [[], [{ id: 0, name: 'Zero' }], [{ id: 21, name: 'Overflow' }], [{ id: 1, name: '' }], [{ id: 1, name: 'A' }, { id: 1, name: 'B' }]]) {
    assert.throws(() => V.validate(config(accessory([control('television', 'tv', { options: { inputs } })]))));
  }
});

test('virtual feedback references are validated and direct or indirect feedback loops are rejected', () => {
  const a = control('cover', 'a', { feedback: { CurrentPosition: virtualRef('b', 'CurrentPosition') } });
  const b = control('cover', 'b', { feedback: { CurrentPosition: virtualRef('c', 'CurrentPosition') } });
  const c = control('cover', 'c', { feedback: { CurrentPosition: virtualRef('a', 'TargetPosition') } });
  assert.doesNotThrow(() => V.validate(config(accessory([a, b, c]))));
  const direct = clone(a); direct.feedback.CurrentPosition = virtualRef('a', 'CurrentPosition');
  assert.throws(() => V.validate(config(accessory([direct]))), /schleife/);
  c.feedback.CurrentPosition = virtualRef('a', 'CurrentPosition');
  assert.throws(() => V.validate(config(accessory([a, b, c]))), /schleife/);
  for (const source of [virtualRef('missing', 'CurrentPosition'), virtualRef('b', 'Missing'), { area: 'other', deviceId: 'x', metric: 'On' }]) {
    const bad = control('cover', 'a', { feedback: { CurrentPosition: source } });
    assert.throws(() => V.validate(config(accessory([bad, control('cover', 'b')]))));
  }
  assert.throws(() => V.validate(config(accessory([control('cover', 'c', { feedback: { TargetPosition: virtualRef('c', 'CurrentPosition') } })]))));
});

test('valve links stay inside one accessory and target declared valve services only', () => {
  const irrigation = control('irrigation', 'zones', { linkedControls: ['first', 'second'] });
  const first = control('valve', 'first', { options: { valveType: 1 } }), second = control('valve', 'second');
  assert.doesNotThrow(() => V.validate(config(accessory([irrigation, first, second]))));
  for (const linkedControls of [['missing'], ['zones'], ['first', 'first']]) {
    assert.throws(() => V.validate(config(accessory([{ ...irrigation, linkedControls }, first, second]))));
  }
  assert.throws(() => V.validate(config(accessory([control('switch', 's', { linkedControls: ['first'] }), first]))));
  assert.throws(() => V.validate(config(accessory([control('valve', 'v', { options: { valveType: 4 } })]))));
});

test('configuration helpers preserve exact accessory/channel identities, enabled state and Scene registry', () => {
  const cfg = config(accessory([control('switch', 'same', { bindings: [binding()] }), control('button', 'off', { enabled: false, bindings: [binding('On', true, { sceneId: 'scene-b' })] })], 'first'),
    { ...accessory([control('switch', 'same')], 'disabled'), enabled: false });
  const before = clone(cfg); V.validate(cfg);
  assert.deepEqual(cfg, before, 'validation is pure');
  assert.equal(V.entries(cfg).length, 1); assert.equal(V.entries(cfg, false).length, 3);
  assert.equal(V.find(cfg, 'first', 'same').control.id, 'same');
  assert.equal(V.find(cfg, 'disabled', 'same'), undefined);
  assert.equal(V.find(cfg, 'disabled', 'same', false).accessory.id, 'disabled');
  assert.deepEqual([...V.sceneIds(cfg)], ['scene-a']);
  assert.equal(V.matches(binding(), 'On', true), true); assert.equal(V.matches(binding(), 'On', false), false);
  assert.equal(V.matches({ property: 'Brightness' }, 'Brightness', 0), true);
});

test('generic HAP services, metadata mutations and undeclared characteristics cannot be injected into bindings', () => {
  for (const type of ['CameraRTPStreamManagement', 'LockManagement', 'StatelessProgrammableSwitch', 'Microphone', 'InputSource', 'CustomService', '__proto__']) {
    assert.equal(V.getType(type), undefined);
    assert.throws(() => V.validate(config(accessory([{ id: 'bad', name: 'Bad', type, bindings: [] }]))));
  }
  for (const property of ['ConfiguredName', 'Name', 'TemperatureDisplayUnits', 'Identify', 'PairSetup', 'CurrentPosition']) {
    assert.throws(() => V.validate(config(accessory([control('switch', 'bad', { service: 'Television', bindings: [binding(property, true)] })]))));
  }
});

test('Scene root validation authorizes a manual Scene only through its actual enabled registry binding', () => {
  const M = require('../homebridge-ui/public/scene-model');
  const cfg = config(accessory([control('button', 'press', { bindings: [binding()] })]));
  cfg.devices = [{ id: 'output', name: 'Output', channels: [{ component: 'switch:0', type: 'switch' }] }];
  cfg.scenes = [{ id: 'scene-a', name: 'A', mode: 'on', condition: { kind: 'manual' },
    actions: [{ area: 'devices', deviceId: 'output', component: 'switch:0', property: 'On', value: true }] }];
  assert.doesNotThrow(() => M.validate(cfg.scenes, cfg));
  const unbound = clone(cfg); unbound.virtualControls[0].controls[0].bindings = [];
  assert.throws(() => M.validate(unbound.scenes, unbound), /HomeKit/);
  const missingScene = clone(cfg); missingScene.virtualControls[0].controls[0].bindings[0].sceneId = 'missing';
  assert.throws(() => M.validate(missingScene.scenes, missingScene));
});

test('Scene root validation permits typed internal feedback actions while HomeKit input bindings stay separate', () => {
  const M = require('../homebridge-ui/public/scene-model');
  const cfg = config(accessory([control('security', 'alarm')]));
  cfg.scenes = [{ id: 'clock', name: 'Clock', mode: 'on', condition: { kind: 'time', time: '13:00', days: [4] },
    actions: [{ area: 'virtual', deviceId: 'panel', component: 'alarm', property: 'SecuritySystemCurrentState', value: 4 }] }];
  assert.doesNotThrow(() => M.validate(cfg.scenes, cfg));
  const invalidCurrent = clone(cfg); invalidCurrent.scenes[0].actions[0].value = 5;
  assert.throws(() => M.validate(invalidCurrent.scenes, invalidCurrent));
  const invalidTarget = clone(cfg); invalidTarget.scenes[0].actions[0].property = 'SecuritySystemTargetState';
  assert.throws(() => M.validate(invalidTarget.scenes, invalidTarget));
});

test('Scene root validation rejects direct and indirect control-binding action loops', () => {
  const M = require('../homebridge-ui/public/scene-model');
  const cfg = config(accessory([control('switch', 'a', { bindings: [binding()] }),
    control('switch', 'b', { bindings: [binding('On', true, { sceneId: 'scene-b' })] })]));
  const scene = (id, target) => ({ id, name: id, mode: 'on', condition: { kind: 'manual' },
    actions: [{ area: 'virtual', deviceId: 'panel', component: target, property: 'On', value: true }] });
  cfg.scenes = [scene('scene-a', 'a'), scene('scene-b', 'b')];
  assert.throws(() => M.validate(cfg.scenes, cfg), /Regelschleife/);
  cfg.scenes = [scene('scene-a', 'b'), scene('scene-b', 'a')];
  assert.throws(() => M.validate(cfg.scenes, cfg), /Regelschleife/);
});

test('Scene root validation rejects missing physical feedback sources and momentary/write-only source readings', () => {
  const M = require('../homebridge-ui/public/scene-model');
  const cfg = config(accessory([control('cover', 'c', { feedback: { CurrentPosition: { area: 'shading', deviceId: 'missing', metric: 'position' } } })]));
  assert.throws(() => M.validate([], cfg), /Rückmeldungsquelle/);
  for (const [type, metric] of [['button', 'On'], ['television', 'RemoteKey']]) {
    const example = config(accessory([control(type, 'input')]));
    example.devices = [{ id: 'output', name: 'Output', channels: [{ component: 'switch:0', type: 'switch' }] }];
    example.scenes = [{ id: 'source', name: 'Source', mode: 'on',
      condition: { kind: 'status', source: { area: 'virtual', deviceId: 'panel', component: 'input', metric }, operator: 'eq', value: type === 'button' ? true : 8 },
      actions: [{ area: 'devices', deviceId: 'output', component: 'switch:0', property: 'On', value: true }] }];
    assert.throws(() => M.validate(example.scenes, example), /Quelle/);
  }
});
