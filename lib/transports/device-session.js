'use strict';
const physicalId = value => {
  const id = String(value ?? '').toLowerCase().replace(/:/g, '').match(/[0-9a-f]{12}$/)?.[0];
  if (!id) throw Error('A verified 12-digit hardware ID is required');
  return id;
};
// Null removes a transient property, arrays replace, objects merge recursively.
function overlay(base, delta) {
  const result = { ...base };
  for (const [key, value] of Object.entries(delta)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) continue;
    if (value === null) delete result[key];
    else result[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? overlay(result[key], value) : structuredClone(value);
  }
  return result;
}
module.exports = { physicalId, overlay };
