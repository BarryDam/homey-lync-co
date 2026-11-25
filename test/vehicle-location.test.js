const assert = require('node:assert/strict');
const test = require('node:test');
const { formatVehicleAddress } = require('../.homeybuild/lib/vehicle-location');

test('formats a vehicle address from geospatial address components', () => {
  const response = {
    addressComponents: [
      { longName: 'Rotterdam', types: ['locality'] },
      { longName: '12', types: ['street_number'] },
      { longName: 'Coolsingel', types: ['route'] },
    ],
  };

  assert.equal(formatVehicleAddress(response), 'Coolsingel 12, Rotterdam');
});

test('formats a city when no street information is returned', () => {
  assert.equal(
    formatVehicleAddress({
      addressComponents: [{ longName: 'Rotterdam', types: ['locality'] }],
    }),
    'Rotterdam',
  );
});

test('returns no address for malformed or unrecognized responses', () => {
  assert.equal(formatVehicleAddress(null), undefined);
  assert.equal(formatVehicleAddress({ addressComponents: [] }), undefined);
  assert.equal(
    formatVehicleAddress({
      addressComponents: [{ longName: 42, types: ['locality'] }],
    }),
    undefined,
  );
});
