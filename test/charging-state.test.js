const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getBatteryIndicatorUnits,
  getBatteryStatusText,
  getChargingStatus,
  getChargingTransition,
} = require('../.homeybuild/lib/charging-state');
const { usesUnverifiedTls } = require('../.homeybuild/lib/lynkco-client');

const idle = 'CHARGER_STATE_IDLE';
const charging = 'CHARGER_STATE_CHARGN';

test('reports whether the vehicle is charging', () => {
  assert.equal(getChargingStatus(charging), 'charging');
  assert.equal(getChargingStatus(idle), 'not-charging');
  assert.equal(getChargingStatus('CHARGER_STATE_UNSPECIFIED'), 'unknown');
});

test('adds localized charging text to the battery indicator units only when charging', () => {
  assert.deepEqual(getBatteryIndicatorUnits(true), {
    en: '% · Charging',
    nl: '% · Aan het opladen',
  });
  assert.deepEqual(getBatteryIndicatorUnits(false), { en: '%', nl: '%' });
});

test('shows charging text alongside the battery percentage only while charging', () => {
  assert.equal(getBatteryStatusText(78, true, 'nl-NL'), '78% · Aan het opladen');
  assert.equal(getBatteryStatusText(78, false, 'nl-NL'), '78%');
  assert.equal(getBatteryStatusText(78, true, 'en-US'), '78% · Charging');
});

test('shows charging text when the battery percentage is unavailable', () => {
  assert.equal(getBatteryStatusText(undefined, true, 'nl-NL'), 'Aan het opladen');
  assert.equal(getBatteryStatusText(undefined, false, 'nl-NL'), '');
});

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

test('only skips TLS verification for the affected connected-car hosts', () => {
  for (const host of [
    'user-lifecycle-tls.aion.connectedcar.cloud',
    'vehicle-data-tls.aion.connectedcar.cloud',
    'remote-vehicle-control-tls.aion.connectedcar.cloud',
    'delegated-driver-tls.aion.connectedcar.cloud',
    'geospatial-locator-tls.aion.connectedcar.cloud',
  ]) {
    assert.equal(usesUnverifiedTls(host), true);
  }

  assert.equal(usesUnverifiedTls('login.lynkco.com'), false);
  assert.equal(usesUnverifiedTls('iam-service-prod.westeurope.cloudapp.azure.com'), false);
  assert.equal(usesUnverifiedTls('attacker.aion.connectedcar.cloud'), false);
});
