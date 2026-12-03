// SEO migration safeguards: redirect manager rules (one hop, no loops, no catch-all), CSV import/export, 404 monitor.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { P, client } from './helpers.js';
import { config } from '../../src/server/config.js';

let app, M, as;
before(async () => {
  ({ app, M } = await startStack());
  const c = client(app);
  await c.setup(['editor', 'content_manager']);
  ({ as } = c);
});
after(stopStack);
const rd = (from, to, extra = {}) => ({ from, to, code: 301, match: 'exact', active: true, ...extra });

describe('redirect manager keeps every redirect to one hop', () => {
  test('a destination that is itself redirected is flattened to the final URL', async () => {
    await as('editor').post('/redirects', rd('/zz-b/', '/contact-us/')).expect(201);
    const a = (await as('editor').post('/redirects', rd('/zz-a/', '/zz-b/')).expect(201)).body.data;
    assert.equal(a.to, '/contact-us/');
  });
  test('rules pointing at a newly redirected URL are re-pointed (no chain is created)', async () => {
    await as('editor').post('/redirects', rd('/zz-c/', '/zz-d/')).expect(201);
    await as('editor').post('/redirects', rd('/zz-d/', '/about-us/')).expect(201);
    assert.equal((await M.Redirect.findOne({ from: '/zz-c/' }).lean()).to, '/about-us/');
  });
  test('loops are refused', async () => {
    await as('editor').post('/redirects', rd('/zz-e/', '/zz-f/')).expect(201);
    const r = await as('editor').post('/redirects', rd('/zz-f/', '/zz-e/')).expect(422);
    assert.match(r.body.error.message, /loop/);
    await as('editor').post('/redirects', rd('/zz-g/', '/zz-g/')).expect(422);
  });
  test('a prefix rule cannot point inside itself, and "/" catch-alls are refused', async () => {
    await as('editor').post('/redirects', rd('/zz-h/', '/zz-h/sub/', { match: 'prefix' })).expect(422);
    const r = await as('editor').post('/redirects', rd('/', '/', { match: 'prefix' })).expect(422);
    assert.match(r.body.error.message, /every missing URL/);
  });
  test('full URLs on this site are stored as paths; a 410 destination is refused', async () => {
    const r = (await as('editor').post('/redirects', rd('/zz-i/', 'https://www.marqueehire.ie/contact-us/')).expect(201)).body.data;
    assert.equal(r.to, '/contact-us/');
    await as('editor').post('/redirects', { from: '/zz-gone/', code: 410, match: 'exact', active: true }).expect(201);
    await as('editor').post('/redirects', rd('/zz-j/', '/zz-gone/')).expect(422);
  });
  test('content managers cannot change redirects', async () => {
    await as('content_manager').post('/redirects', rd('/zz-k/', '/contact-us/')).expect(403);
  });
});

describe('CSV import / export', () => {
  const csv = 'existing_url,new_url,code\r\nhttps://www.marqueehire.ie/zz-imp-1/,/contact-us/,301\r\n/zz-imp-2/,/zz-imp-1/,\r\n/zz-imp-3/,,410\r\n/zz-imp-4/,/zz-imp-4/,301\r\n"/zz-imp-5/","/news/?x=1,2",301\r\n';
  test('dry run validates without saving; import applies the same rules', async () => {
    const dry = (await as('editor').post('/seo/redirects/import', { csv, dryRun: true }).expect(200)).body.data;
    assert.equal(dry.rows, 5);
    assert.equal(dry.errors.length, 1);
    assert.equal(dry.errors[0].line, 5);
    assert.equal(await M.Redirect.countDocuments({ from: /^\/zz-imp-/ }), 0);
    const real = (await as('editor').post('/seo/redirects/import', { csv }).expect(200)).body.data;
    assert.equal(real.created, 4);
    assert.equal((await M.Redirect.findOne({ from: '/zz-imp-2/' }).lean()).to, '/contact-us/', 'chain flattened on import');
    assert.equal((await M.Redirect.findOne({ from: '/zz-imp-3/' }).lean()).code, 410);
    assert.equal((await M.Redirect.findOne({ from: '/zz-imp-5/' }).lean()).to, '/news/?x=1,2', 'quoted CSV fields');
    const again = (await as('editor').post('/seo/redirects/import', { csv }).expect(200)).body.data;
    assert.equal(again.unchanged, 4);
  });
  test('export is CSV and audited; import needs seo.write', async () => {
    const r = await as('editor').get('/seo/redirects/export').expect(200);
    assert.match(r.headers['content-type'], /text\/csv/);
    assert.match(r.text, /zz-imp-1/);
    await as('content_manager').post('/seo/redirects/import', { csv }).expect(403);
    assert.ok(await M.AuditLog.exists({ entityType: 'redirects', action: 'import' }));
  });
});

describe('404 monitor', () => {
  const report = { notFound: [{ path: '/zz-missing/', count: 3, referrer: 'https://example.com/a', ua: 'Googlebot/2.1' }, { path: '/wp-login.php', count: 9 }], redirects: { '/zz-a/': 2 } };
  test('traffic reports need the server-to-server secret', async () => {
    await request(app).post(P('/traffic-report')).send(report).expect(401);
    await request(app).post(P('/traffic-report')).set('x-revalidate-secret', 'wrong').send(report).expect(401);
  });
  test('404s are aggregated (scanner noise ignored) and redirect hits counted', async () => {
    const before = (await M.Redirect.findOne({ from: '/zz-a/' }).lean()).hits || 0;
    await request(app).post(P('/traffic-report?flush=true')).set('x-revalidate-secret', config.REVALIDATE_SECRET).send(report).expect(200);
    await request(app).post(P('/traffic-report?flush=true')).set('x-revalidate-secret', config.REVALIDATE_SECRET).send(report).expect(200);
    const list = (await as('editor').get('/seo/not-found').expect(200)).body;
    const row = list.items.find((x) => x.path === '/zz-missing/');
    assert.equal(row.hits, 6);
    assert.equal(row.bots, 2);
    assert.deepEqual(row.referrers, ['https://example.com/a']);
    assert.ok(!list.items.some((x) => x.path === '/wp-login.php'));
    assert.equal((await M.Redirect.findOne({ from: '/zz-a/' }).lean()).hits, before + 4);
  });
  test('creating a redirect marks the 404 as fixed; entries can be ignored', async () => {
    await as('editor').post('/redirects', rd('/zz-missing/', '/contact-us/')).expect(201);
    const row = (await as('editor').get('/seo/not-found').expect(200)).body.items.find((x) => x.path === '/zz-missing/');
    assert.equal(row.redirected, true);
    await as('editor').patch(`/seo/not-found/${row.id}`, { ignored: true }).expect(200);
    assert.ok(!(await as('editor').get('/seo/not-found').expect(200)).body.items.some((x) => x.path === '/zz-missing/'));
    await as('content_manager').del(`/seo/not-found/${row.id}`).expect(403);
  });
});
