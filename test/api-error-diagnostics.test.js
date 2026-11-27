const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const https = require('node:https');
const test = require('node:test');
const { default: LynkCoClient, getSafeApiErrorDiagnostics } = require('../.homeybuild/lib/lynkco-client');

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

function createClientWithResponses(t, responses) {
  let count = 0;
  const request = t.mock.method(https, 'request', (_url, _options, callback) => {
    const [statusCode, body] = responses[count++];
    const outgoing = new EventEmitter();
    outgoing.setTimeout = () => {};
    outgoing.end = () => {
      const response = Object.assign(new EventEmitter(), {
        statusCode,
        headers: { 'x-request-id': 'req-1234-abcd' },
      });
      callback(response);
      response.emit('data', Buffer.from(JSON.stringify(body)));
      response.emit('end');
    };
    return outgoing;
  });
  const client = new LynkCoClient(() => ({ cccToken: 'test-token' }), () => {});
  return { client, request };
}

const forbiddenResponse = [403, { code: 'Forbidden', message: 'Private response details' }];

test('a 403 from the driver lookup is labeled and prevents the remote command', async (t) => {
  const { client, request } = createClientWithResponses(t, [forbiddenResponse]);

  await assert.rejects(client.setClimate('test-vin', true), {
    statusCode: 403,
    message: 'Lynk & Co driver lookup failed (HTTP 403; API code Forbidden, request ID req-1234-abcd).',
  });
  assert.equal(request.mock.callCount(), 1);
  assert.match(request.mock.calls[0].arguments[0], /\/drivers$/);
});

for (const [command, run] of [
  ['doorunlock', (client) => client.setLocked('test-vin', false)],
  ['climate', (client) => client.setClimate('test-vin', true)],
  ['honkflash', (client) => client.startHonk('test-vin')],
]) {
  test(`a 403 from the ${command} command is labeled after a successful driver lookup`, async (t) => {
    const { client, request } = createClientWithResponses(t, [
      [200, { drivers: [{ userId: 'test-driver' }] }],
      forbiddenResponse,
    ]);

    await assert.rejects(run(client), {
      statusCode: 403,
      message: 'Lynk & Co remote command failed (HTTP 403; API code Forbidden, request ID req-1234-abcd).',
    });
    assert.equal(request.mock.callCount(), 2);
    const [url, options] = request.mock.calls[1].arguments;
    assert.ok(url.endsWith(`/remotecontrol/${command}`));
    assert.equal(options.method, 'POST');
  });
}
