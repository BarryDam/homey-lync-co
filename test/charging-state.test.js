const assert = require('node:assert/strict');
const test = require('node:test');
const { getChargingTransition } = require('../.homeybuild/lib/charging-state');

const idle = 'CHARGER_STATE_IDLE';
const charging = 'CHARGER_STATE_CHARGN';

test('detects a transition into charging', () => {
  assert.deepEqual(getChargingTransition(idle, charging), {
    nextState: charging,
    event: 'charging-started',
  });
});

test('detects full charge when charging ends at 100 percent', () => {
  assert.deepEqual(getChargingTransition(charging, idle, 100), {
    nextState: idle,
    event: 'charging-completed',
  });
});

test('distinguishes charging stopped before full', () => {
  assert.deepEqual(getChargingTransition(charging, idle, 84), {
    nextState: idle,
    event: 'charging-stopped',
  });
});

test('does not classify a stop until a battery level is available', () => {
  assert.deepEqual(getChargingTransition(charging, idle), {});
});

test('ignores unknown charging states', () => {
  assert.deepEqual(getChargingTransition(charging, 'CHARGER_STATE_UNSPECIFIED', 100), {});
});

test('uses the first observed state as a baseline without firing a trigger', () => {
  assert.deepEqual(getChargingTransition(undefined, charging), { nextState: charging });
});

test('does not fire repeatedly while charging state remains unchanged', () => {
  assert.deepEqual(getChargingTransition(charging, charging), { nextState: charging });
});
