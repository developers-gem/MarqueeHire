import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubEvent, captureError, monitoringEnabled } from '../../src/shared/monitoring.js';

test('error events never carry cookies, bodies, query strings, auth headers or payment tokens', () => {
  const e = scrubEvent({
    request: { url: 'https://x.ie/api/v1/public/payment-requests/SECRET123/pay?t=abc', cookies: { aio_rt: 'x' }, data: '{"password":"p"}', query_string: 't=abc', headers: { authorization: 'Bearer x', 'x-revalidate-secret': 's', 'x-forwarded-for': '1.2.3.4', 'user-agent': 'UA' } },
    user: { id: 'u1', email: 'a@b.ie', ip_address: '1.2.3.4' },
  });
  assert.equal(e.request.url, 'https://x.ie/api/v1/public/payment-requests/[redacted]/pay');
  assert.equal(e.request.cookies, undefined);
  assert.equal(e.request.data, undefined);
  assert.equal(e.request.query_string, undefined);
  assert.deepEqual(Object.keys(e.request.headers), ['user-agent']);
  assert.deepEqual(e.user, { id: 'u1' });
});
test('monitoring is off (and capture is a no-op) without SENTRY_DSN', () => {
  assert.equal(monitoringEnabled(), false);
  assert.doesNotThrow(() => captureError(new Error('x')));
});
