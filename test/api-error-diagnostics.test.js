const assert = require('node:assert/strict');
const test = require('node:test');
const { getSafeApiErrorDiagnostics } = require('../.homeybuild/lib/lynkco-client');

test('exposes only a safe API error code and allowlisted request ID', () => {
  const diagnostics = getSafeApiErrorDiagnostics(
    JSON.stringify({
      error: {
        code: 'REMOTE_CONTROL_DENIED',
        message: 'Sensitive server details must not be exposed',
      },
    }),
    {
      'x-correlation-id': 'req-1234-abcd',
      authorization: 'Bearer sensitive-token',
    },
  );

  assert.deepEqual(diagnostics, {
    errorCode: 'REMOTE_CONTROL_DENIED',
    requestId: 'req-1234-abcd',
  });
});

test('ignores malformed bodies, unsafe codes and unrecognized request headers', () => {
  assert.deepEqual(
    getSafeApiErrorDiagnostics(
      '{"error_code":"contains spaces","error_description":"sensitive"}',
      {
        'x-correlation-id': 'req id with spaces',
        authorization: 'Bearer sensitive-token',
      },
    ),
    {},
  );
  assert.deepEqual(getSafeApiErrorDiagnostics('not-json'), {});
});
