const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const test = require('node:test');
const { runInNewContext } = require('node:vm');
const manifest = require('../app.json');

const driver = manifest.drivers.find(({ id }) => id === 'lynkco');
const button = 'lynkco_start_pre_climate';

const filename = require.resolve('../.homeybuild/drivers/lynkco/device');
const requireLocal = createRequire(filename);
const deviceModule = { exports: {} };
runInNewContext(readFileSync(filename, 'utf8'), {
  module: deviceModule,
  require: (id) => id === 'homey' ? { Device: class {} } : requireLocal(id),
  setInterval: () => undefined,
}, { filename });
const LynkCoDevice = deviceModule.exports;

test('pre-climate is available in the device controls for new and already paired cars', async () => {
  assert.ok(driver.capabilities.includes(button));
  assert.equal(manifest.capabilities[button].uiComponent, 'button');
  assert.notEqual(driver.capabilitiesOptions?.[button]?.maintenanceAction, true);

  for (const alreadyPaired of [false, true]) {
    const device = new LynkCoDevice();
    const capabilities = new Set(driver.capabilities.filter((id) => !alreadyPaired || id !== button));
    const listeners = new Map();
    const vin = 'test-vin';
    const climateError = new Error('Vehicle rejected the command');
    const setClimate = test.mock.fn(async () => {});
    device.homey = { app: { setClimate } };
    device.getData = () => ({ vin });
    device.hasCapability = (id) => capabilities.has(id);
    device.addCapability = async (id) => capabilities.add(id);
    device.registerCapabilityListener = (id, listener) => {
      assert.ok(capabilities.has(id));
      listeners.set(id, listener);
    };
    device.refreshVehicle = async () => {};

    await device.onInit();
    assert.equal(setClimate.mock.callCount(), 0);
    await listeners.get(button)(true);
    assert.equal(setClimate.mock.callCount(), 1);
    assert.deepEqual(Array.from(setClimate.mock.calls[0].arguments), [vin, true]);

    setClimate.mock.mockImplementation(async () => { throw climateError; });
    await assert.rejects(() => listeners.get(button)(true), climateError);
  }
});
