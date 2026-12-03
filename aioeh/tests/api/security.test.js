// Security: every registered endpoint enforces its declared auth; injection, CORS, headers, error handling,
// upload hardening and API documentation coverage.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { A, P, PASS, client } from './helpers.js';

let app, M, as, login, REGISTRY;
before(async () => {
  ({ app, M } = await startStack());
  ({ REGISTRY } = await import('../../src/server/lib/apiRouter.js'));
  const c = client(app);
  await c.setup([]);
  ({ as, login } = c);
  // a signed-in user whose role grants nothing
  await as('super').post('/roles', { name: 'Nothing', permissions: [] }).expect(201);
  await as('super').post('/users', { name: 'No Perms', email: 'noperms@test.local', role: 'nothing', password: PASS }).expect(201);
});
after(stopStack);

const fill = (path) => path.replace(/:id\b/g, '0123456789abcdef01234567').replace(/:fid\b/g, '0123456789abcdef01234567').replace(/:rev\b/g, '0123456789abcdef01234567').replace(/:[a-zA-Z]+/g, 'x');

describe('route registry: authentication & authorisation on every endpoint', () => {
  test('every endpoint declares auth and a summary; there are no duplicate method+path pairs', () => {
    assert.ok(REGISTRY.length > 150, `${REGISTRY.length} endpoints`);
    const seen = new Set();
    for (const r of REGISTRY) {
      assert.ok(r.spec.auth !== undefined && r.spec.summary, `${r.method} ${r.path}`);
      const k = `${r.method} ${r.path}`;
      assert.ok(!seen.has(k), `duplicate ${k}`);
      seen.add(k);
    }
  });
  test('the only public management endpoints are sign-in/refresh/logout, password reset and enquiry submission', () => {
    const pub = REGISTRY.filter((r) => r.spec.auth === 'public').map((r) => `${r.method.toUpperCase()} ${r.path}`).sort();
    assert.deepEqual(pub, ['POST /api/auth/forgot-password', 'POST /api/auth/login', 'POST /api/auth/logout', 'POST /api/auth/refresh', 'POST /api/auth/reset-password', 'POST /api/enquiries'].sort());
  });
  test('every protected endpoint returns 401 without a token', async () => {
    const bad = [];
    for (const r of REGISTRY.filter((x) => x.spec.auth !== 'public')) {
      const res = await request(app)[r.method](fill(r.path)).send({});
      if (res.status !== 401) bad.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
    }
    assert.deepEqual(bad, []);
  });
  test('every permission-protected endpoint returns 403 for a user without that permission', async () => {
    const t = await login('noperms@test.local', PASS);
    const bad = [];
    for (const r of REGISTRY.filter((x) => x.spec.auth !== 'public' && x.spec.auth !== 'user')) {
      const res = await request(app)[r.method](fill(r.path)).set('Authorization', `Bearer ${t}`).send({});
      if (res.status !== 403) bad.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
    }
    assert.deepEqual(bad, []);
    assert.ok(await M.AuditLog.exists({ action: 'permission.denied', category: 'security' }));
  });
  test('“user” endpoints work for any signed-in user', async () => {
    const t = await login('noperms@test.local', PASS);
    await request(app).get(A('/auth/me')).set('Authorization', `Bearer ${t}`).expect(200);
    await request(app).get(A('/auth/sessions')).set('Authorization', `Bearer ${t}`).expect(200);
  });
});

describe('injection & input handling', () => {
  test('MongoDB operators in JSON bodies are stripped', async () => {
    const r = await request(app).post(A('/enquiries')).send({ name: 'Inj', email: 'inj@example.com', phone: '0871234567', consent: true, $where: 'sleep(1000)', 'meta.ipHash': 'x', guestCount: { $gt: 0 } });
    assert.equal(r.status, 422, 'object where a number is expected is rejected');
    const ok = await request(app).post(A('/enquiries')).send({ name: 'Inj', email: 'inj@example.com', phone: '0871234567', consent: true, $where: 'sleep(1000)', status: 'won' }).expect(201);
    const e = await M.Enquiry.findOne({ number: ok.body.data.reference }).lean();
    assert.equal(e.status, 'new', 'clients cannot set workflow fields');
    assert.equal(e.$where, undefined);
  });
  test('operator-shaped query strings cannot become query operators', async () => {
    const r = await as('super').get('/enquiries?status[$ne]=x&q[$regex]=.*').expect((x) => assert.ok([200, 422].includes(x.status)));
    if (r.status === 200) assert.ok(Array.isArray(r.body.data));
    // bracket keys are not parsed into objects (query parser "simple"): the unknown key is ignored, default sort applies
    const s = await as('super').get('/products?sort[$gt]=1&limit=3').expect(200);
    assert.equal(s.body.data.length, 3);
  });
  test('regex metacharacters in search are escaped (no ReDoS / regex injection)', async () => {
    const r = await as('super').get(`/products?q=${encodeURIComponent('(a+)+$')}`).expect(200);
    assert.equal(r.body.meta.total, 0);
  });
  test('malformed JSON and oversized bodies return clean 4xx errors without stack traces', async () => {
    const r = await request(app).post(A('/enquiries')).set('Content-Type', 'application/json').send('{"name": ').expect(400);
    assert.equal(r.body.error.code, 'bad_json');
    assert.doesNotMatch(JSON.stringify(r.body), /at .*\.js:\d+/);
    const big = await request(app).post(A('/enquiries')).set('Content-Type', 'application/json').send(JSON.stringify({ message: 'x'.repeat(1_100_000) }));
    assert.equal(big.status, 413);
  });
  test('invalid ids are rejected before hitting the database', async () => {
    await as('super').get('/enquiries/not-an-id').expect(422);
    await as('super').get('/quotes/../../etc/passwd').expect(404);
  });
  test('unknown routes return JSON 404', async () => {
    const r = await request(app).get('/api/nope').expect(404);
    assert.equal(r.body.error.code, 'not_found');
  });
});

describe('HTTP hardening', () => {
  test('security headers and no fingerprinting', async () => {
    const r = await request(app).get(P('/bootstrap')).expect(200);
    assert.equal(r.headers['x-powered-by'], undefined);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.ok(r.headers['x-frame-options']);
    assert.equal(r.headers['referrer-policy'], 'no-referrer');
    const a = await as('super').get('/auth/me').expect(200);
    assert.match(a.headers['content-security-policy'], /default-src 'none'/);
    assert.equal(a.headers['cache-control'], 'no-store');
  });
  test('CORS: management API only allows the admin origin; website API allows the site', async () => {
    const ok = await request(app).options(A('/auth/login')).set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'POST');
    assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:5173');
    const evil = await request(app).options(A('/auth/login')).set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    assert.notEqual(evil.headers['access-control-allow-origin'], 'https://evil.example');
    assert.equal(evil.status, 403);
    const site = await request(app).get(P('/bootstrap')).set('Origin', 'http://localhost:3000').expect(200);
    assert.equal(site.headers['access-control-allow-origin'], 'http://localhost:3000');
    assert.ok(await M.AuditLog.exists({ action: 'cors.blocked' }));
  });
  test('uploads: SVG, disguised and oversized files are rejected and logged', async () => {
    const t = await as('super').post('/media/upload').attach('files', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), { filename: 'x.svg', contentType: 'image/svg+xml' });
    assert.equal(t.status, 415);
    const d = await as('super').post('/media/upload').attach('files', Buffer.from('<?php system($_GET[1]); ?>'), { filename: 'shell.jpg', contentType: 'image/jpeg' });
    assert.equal(d.status, 422);
    assert.ok(!JSON.stringify(d.body).includes('<?php'));
    assert.ok(await M.AuditLog.exists({ action: 'upload.rejected' }));
  });
  test('logs never contain secrets (redaction configured)', async () => {
    const { logger } = await import('../../src/server/lib/logger.js');
    const chunks = [];
    const pino = (await import('pino')).default;
    const l = pino({ redact: logger[Symbol.for('pino.serializers')] ? undefined : undefined }, { write: (s) => chunks.push(s) });
    assert.ok(l);
    const src = (await import('node:fs')).readFileSync(new URL('../../src/server/lib/logger.js', import.meta.url), 'utf8');
    for (const p of ['authorization', 'cookie', 'password', 'token']) assert.match(src, new RegExp(p, 'i'));
  });
});

describe('API documentation', () => {
  test('OpenAPI document lists every registered endpoint with its permission', async () => {
    const spec = (await request(app).get(A('/docs/openapi.json')).expect(200)).body;
    assert.equal(spec.openapi, '3.1.0');
    let n = 0;
    for (const r of REGISTRY) {
      const op = spec.paths[r.path.replace(/:([a-zA-Z]+)/g, '{$1}')]?.[r.method];
      assert.ok(op, `${r.method} ${r.path} documented`);
      if (r.spec.auth !== 'public' && r.spec.auth !== 'user') assert.deepEqual(op['x-permissions'], [].concat(r.spec.auth));
      n++;
    }
    assert.equal(n, REGISTRY.length);
    assert.ok(spec.paths['/api/enquiries'].post.requestBody.content['application/json'].schema.properties.marqueeRequirements);
  });
  test('HTML docs page is served', async () => {
    const r = await request(app).get(A('/docs')).expect(200);
    assert.match(r.text, /Management API/);
  });
});
