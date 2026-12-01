'use strict';

// Shelly's host-reported model metadata distinguishes the original BLU Motion
// (5, actual lux) from BLU Motion ZB (19, ordinal light level). A configured
// sensorType is a user label and cannot establish this capability.
function unsupportedSensor(device, component) {
  return device?.attrs?.model_id === 5 && component?.config?.obj_id === 100;
}

module.exports = { unsupportedSensor };
