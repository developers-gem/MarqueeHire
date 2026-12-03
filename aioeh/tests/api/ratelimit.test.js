// Rate limits (enabled for this file only; other test files run with limits relaxed).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

process.env.TEST_RATE_LIMITS = '1';
process.env.AUTH_RATE_LIMIT = '5';
process.env.API_RATE_LIMIT = '40';
process.env.PUBLIC_READ_RATE_LIMIT = '30';
const { startStack, stopStack } = await import('./harness.js');
const { A, CSRF } = await import('./helpers.js');

let app, M;
before(async () => ({ app, M } = await startStack()));
after(stopStack);

test('sign-in attempts are limited per IP and the block is security-logged', async () => {
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await request(app).post(A('/auth/login')).set(CSRF).send({ email: 'x@test.local', password: 'wrong-wrong-1' })).status);
  assert.deepEqual(codes.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.equal(codes[6], 429);
  assert.ok(await M.AuditLog.exists({ action: 'rate_limited' }));
});

test('token refresh is not throttled by the sign-in limiter (page reloads must not log staff out)', async () => {
  const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await request(app).post(A('/auth/refresh')).set(CSRF)).status);
  assert.ok(codes.every((c) => c === 401), codes.join(','));
});

test('public enquiry submissions are limited (10 per minute)', async () => {
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await request(app).post(A('/enquiries')).send({ name: 'Spam', email: 's@example.com', phone: '0871234567', consent: true })).status);
  assert.equal(codes.filter((c) => c === 201).length, 10);
  assert.equal(codes.at(-1), 429);
});

test('management API has a per-IP ceiling', async () => {
  const codes = [];
  for (let i = 0; i < 45; i++) codes.push((await request(app).get(A('/auth/me'))).status);
  assert.ok(codes.includes(429));
  const r = await request(app).get(A('/auth/me'));
  assert.equal(r.body.error.code, 'rate_limited');
  assert.ok(r.headers['ratelimit-policy'] || r.headers['ratelimit']);
});

test('website API reads are limited per visitor IP; SSR calls from the web server are exempt', async () => {
  const visitor = [];
  for (let i = 0; i < 32; i++) visitor.push((await request(app).get('/api/v1/public/faqs').set('X-Forwarded-For', '203.0.113.9')).status);
  assert.equal(visitor.filter((c) => c === 429).length, 2);
  // another visitor is unaffected
  await request(app).get('/api/v1/public/faqs').set('X-Forwarded-For', '203.0.113.10').expect(200);
  // the SSR server (loopback, no X-Forwarded-For) renders every visitor's pages and is not limited
  for (let i = 0; i < 40; i++) await request(app).get('/api/v1/public/faqs').expect(200);
});

test('management API limits count per signed-in user, not per office IP', async () => {
  const { SUPER, PASS } = await import('./helpers.js');
  const OFFICE = '198.51.100.30'; // both staff members browse from the same office IP
  const login = async (email, password) => (await request(app).post(A('/auth/login')).set(CSRF).set('X-Forwarded-For', OFFICE).send({ email, password })).body.data?.accessToken;
  const a = await login(SUPER.email, SUPER.password);
  await request(app).post(A('/users')).set('X-Forwarded-For', OFFICE).set('Authorization', `Bearer ${a}`).send({ name: 'Second', email: 'second@test.local', role: 'editor', password: PASS, status: 'active' });
  const b = await login('second@test.local', PASS);
  assert.ok(a && b, 'both users signed in');
  // user A uses up the whole budget (40/min in this file) from this IP…
  let lastA = 0;
  for (let i = 0; i < 42; i++) lastA = (await request(app).get(A('/auth/me')).set('X-Forwarded-For', OFFICE).set('Authorization', `Bearer ${a}`)).status;
  assert.equal(lastA, 429, 'user A is limited');
  // …user B on the same IP is unaffected
  assert.equal((await request(app).get(A('/auth/me')).set('X-Forwarded-For', OFFICE).set('Authorization', `Bearer ${b}`)).status, 200);
  // a forged token does not get its own bucket (falls back to the IP's anonymous bucket)
  const forged = (await request(app).get(A('/auth/me')).set('Authorization', 'Bearer forged.token.value')).status;
  assert.ok([401, 429].includes(forged));
});
