const assert = require('node:assert/strict');
const test = require('node:test');
const { getOpeningsStatus } = require('../.homeybuild/lib/openings-state');

const closedOpenings = {
  vls: {
    doorOpenStatusDriver: 'DOOR_OPEN_STATUS_CLOSED',
    doorOpenStatusDriverRear: 'DOOR_OPEN_STATUS_CLOSED',
    doorOpenStatusPassenger: 'DOOR_OPEN_STATUS_CLOSED',
    doorOpenStatusPassengerRear: 'DOOR_OPEN_STATUS_CLOSED',
    windowStatusDriver: 'WINDOW_STATUS_CLOSED',
    windowStatusDriverRear: 'WINDOW_STATUS_CLOSED',
    windowStatusPassenger: 'WINDOW_STATUS_CLOSED',
    windowStatusPassengerRear: 'WINDOW_STATUS_CLOSED',
    sunroofOpenStatus: 'CLOSED',
    trunkOpenStatus: 'CLOSED',
    engineHoodStatus: 'CLOSED',
  },
};

test('reports all openings closed only when every status is known and closed', () => {
  const status = getOpeningsStatus(closedOpenings, 'en');

  assert.equal(status.state, 'closed');
  assert.deepEqual(status.openItems, []);
  assert.deepEqual(status.unknownItems, []);
  assert.equal(status.summary, 'All doors, windows and openings are closed');
});

test('lists open parts and keeps missing statuses visible as unknown', () => {
  const shadow = structuredClone(closedOpenings);
  shadow.vls.doorOpenStatusDriver = 'DOOR_OPEN_STATUS_OPEN';
  delete shadow.vls.trunkOpenStatus;

  const status = getOpeningsStatus(shadow, 'nl');

  assert.equal(status.state, 'open');
  assert.deepEqual(status.openItems, ['Bestuurdersdeur']);
  assert.ok(status.unknownItems.includes('Kofferbak'));
  assert.match(status.summary, /Bestuurdersdeur/);
  assert.match(status.notClosedItems, /Onbekend: Kofferbak/);
});

test('does not interpret an unknown status as closed', () => {
  const status = getOpeningsStatus({}, 'en');

  assert.equal(status.state, 'unknown');
  assert.equal(status.openItems.length, 0);
  assert.equal(status.unknownItems.length, 11);
  assert.match(status.notClosedItems, /^Unknown:/);
});

test('recognizes boolean opening values and explicit not-open status strings', () => {
  const shadow = structuredClone(closedOpenings);
  shadow.vls.doorOpenStatusDriver = true;
  shadow.vls.trunkOpenStatus = 'NOT_OPEN';

  const status = getOpeningsStatus(shadow, 'en');

  assert.equal(status.state, 'open');
  assert.deepEqual(status.openItems, ['Driver door']);
  assert.deepEqual(status.unknownItems, []);
});
