// Phase 7 security regression suite — one block per OWASP Top 10 (2021) category not already covered elsewhere.
// See docs/SECURITY-AUDIT.md for the full audit and where each control is tested.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { A, P, CSRF, PASS, client } from './helpers.js';
import { maskUrl } from '../../src/server/lib/logger.js';
import { config } from '../../src/server/config.js';

let app, M, c;
before(async () => {
  ({ app, M } = await startStack());
  c = client(app);
  await c.setup(['administrator', 'editor', 'content_manager']);
});
after(stopStack);

describe('A01 broken access control', () => {
  test('a user cannot revoke another user’s session (no IDOR on session ids)', async () => {
    const editorSessions = (await c.as('editor').get('/auth/sessions').expect(200)).body.data;
    await c.as('content_manager').del(`/auth/sessions/${editorSessions[0].id}`).expect(404);
    await c.as('editor').get('/auth/me').expect(200);
  });
  test('server-managed fields cannot be mass-assigned', async () => {
    const r = (await c.as('editor').post('/redirects', { from: '/owasp-ma/', to: '/contact-us/', code: 301, match: 'exact', active: true, hits: 99999, createdBy: 'someone-else', source: 'seo-migration' }).expect(201)).body.data;
    const doc = await M.Redirect.findById(r.id).lean();
    assert.equal(doc.hits, 0);
    assert.notEqual(doc.createdBy, 'someone-else');
  });
  test('vertical escalation: an administrator cannot create or promote a Super Admin; nobody can grant themselves permissions', async () => {
    await c.as('administrator').post('/users', { name: 'X', email: 'owasp-sa@test.local', role: 'super_admin', password: 'Lantern-Orchard-Velvet-42', status: 'active' }).expect(403);
    const me = (await c.as('editor').get('/auth/me').expect(200)).body.data;
    await c.as('editor').put(`/users/${me.id}`, { name: me.name, email: me.email, role: 'administrator', status: 'active' }).expect(403);
    await c.as('administrator').put('/roles/editor', { permissions: ['users.write'] }).expect(403);
  });
  test('customer documents need their unguessable token (orders, payments)', async () => {
    await request(app).get(P('/orders/AIO-W-2026-000001')).expect(404);
    await request(app).get(P('/orders/AIO-W-2026-000001')).query({ t: '' }).expect(404);
    await request(app).get(P('/payments/000000000000000000000000/status')).expect(404);
  });
});

describe('A03 injection', () => {
  test('operator objects in public catalogue and form inputs never reach MongoDB as operators', async () => {
    const r = await request(app).get(P('/products')).query('category[$ne]=x&q[$regex]=.*');
    assert.ok([200, 400, 422].includes(r.status));
    if (r.status === 200) assert.ok(Array.isArray(r.body.data));
    const f = await request(app).post(P('/forms/contact/submissions')).send({ name: { $gt: '' }, email: { $ne: null }, message: 'x' });
    assert.ok([400, 422].includes(f.status), `form accepted operator payload (${f.status})`);
  });
});

describe('A05 security misconfiguration / CSRF', () => {
  test('cross-site writes to the website API are refused server-side (not only by the browser)', async () => {
    const r = await request(app).post(P('/forms/contact/submissions')).set('Origin', 'https://evil.example').send({ name: 'x' });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'cors');
  });
  test('“simple” cross-site bodies (text/plain, form-encoded) are never parsed as JSON', async () => {
    const r = await request(app).post(P('/forms/contact/submissions')).set('Content-Type', 'text/plain').send('{"name":"x","email":"a@b.ie","message":"hello there friend"}');
    assert.ok(r.status >= 400 && r.status < 500, `status ${r.status}`);
  });
  test('cookie-authenticated admin endpoints require the CSRF header', async () => {
    await request(app).post(A('/auth/refresh')).expect(403);
    await request(app).post(A('/auth/login')).send({ email: 'editor@test.local', password: PASS }).expect(403);
    await request(app).post(A('/auth/login')).set(CSRF).send({ email: 'editor@test.local', password: PASS }).expect(200);
  });
  test('error responses never leak stack traces or internals', async () => {
    const r = await request(app).get(P('/products/%E0%A4%A'));
    assert.doesNotMatch(JSON.stringify(r.body), /at .+\.js:\d+|node_modules|MongoServerError/);
  });
});

describe('A07 identification & authentication', () => {
  test('weak, common and company-derived passwords are refused when an admin sets a password', async () => {
    for (const password of ['Password2024!', 'MarqueeHire2025!', 'aaaaaaaaaaaaaa']) {
      await c.as('administrator').post('/users', { name: 'Weak', email: `weak-${Math.random().toString(36).slice(2)}@test.local`, role: 'editor', password, status: 'active' }).expect(422);
    }
  });
  test('JWT with alg "none" and with a token signed by another secret are refused', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'x', typ: 'access', iss: 'aioeh-api', aud: 'admin', exp: 9e9 })}.`;
    await c.as(none).get('/auth/me').expect(401);
    const jwt = (await import('jsonwebtoken')).default;
    const forged = jwt.sign({ sub: 'x', typ: 'access', tv: 0, sid: 'x' }, 'not-the-secret-not-the-secret-not-the', { issuer: 'aioeh-api', audience: 'admin', expiresIn: '5m' });
    await c.as(forged).get('/auth/me').expect(401);
    const preview = jwt.sign({ typ: 'preview', type: 'pages', id: 'x' }, config.JWT_SECRET, { issuer: 'aioeh-api', audience: 'preview' });
    await c.as(preview).get('/auth/me').expect(401); // a preview token is never an access token
  });
});

describe('A09 logging', () => {
  test('payment-link tokens and signed query parameters are masked in request logs', () => {
    assert.equal(maskUrl('/api/v1/public/payment-requests/abcDEF123/pay'), '/api/v1/public/payment-requests/[redacted]/pay');
    assert.equal(maskUrl('/api/v1/public/orders/AIO-1?t=secret&x=1'), '/api/v1/public/orders/AIO-1?t=[redacted]&x=1');
    assert.equal(maskUrl('/x?preview=tok'), '/x?preview=[redacted]');
  });
});
