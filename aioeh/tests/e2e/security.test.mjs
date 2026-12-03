/**
 * Security checks against the running stack (production build): response headers on every surface,
 * CSP nonces (fresh per response, on every executable script, zero violations in a real browser),
 * no exposed files, and the admin served with its own strict policy.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const API = (process.env.API_URL || process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const get = (u, o = {}) => fetch(u, { redirect: 'manual', ...o });

describe('website response headers', () => {
  test('CSP uses a fresh nonce per response; every executable script carries it', async () => {
    const [a, b] = await Promise.all([get(`${BASE}/`), get(`${BASE}/`)]);
    const csp = a.headers.get('content-security-policy');
    assert.ok(csp, 'CSP header (production build)');
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    assert.ok(nonce && nonce.length >= 22);
    assert.notEqual(nonce, /'nonce-([^']+)'/.exec(b.headers.get('content-security-policy'))?.[1]);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'self'/);
    const html = await a.text();
    const scripts = [...html.matchAll(/<script([^>]*)>/g)].map((m) => m[1]).filter((attrs) => !/type="application\/ld\+json"/.test(attrs));
    assert.ok(scripts.length > 0);
    for (const attrs of scripts) assert.match(attrs, new RegExp(`nonce="${nonce.replace(/[+/=]/g, '\\$&')}"`), `script without nonce: <script${attrs}>`);
  });
  test('a client cannot inject its own nonce', async () => {
    const r = await get(`${BASE}/`, { headers: { 'x-csp-nonce': 'attacker' } });
    assert.doesNotMatch(r.headers.get('content-security-policy'), /attacker/);
    assert.doesNotMatch(await r.text(), /nonce="attacker"/);
  });
  test('HSTS, nosniff, frame and referrer policies', async () => {
    const h = (await get(`${BASE}/contact-us/`)).headers;
    assert.match(h.get('strict-transport-security'), /max-age=31536000/);
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(h.get('x-powered-by'), null);
  });
  test('no source code, dotfiles or source maps are served', async () => {
    for (const p of ['/.env', '/.git/config', '/server.js', '/package.json', '/build/server/index.js', '/app/root.jsx']) {
      assert.equal((await get(`${BASE}${p}`)).status, 404, p);
    }
    const html = await (await get(`${BASE}/`)).text();
    const js = /<script src="([^"]+\.js)"/.exec(html)?.[1];
    if (js) assert.doesNotMatch(await (await get(`${BASE}${js}`)).text(), /sourceMappingURL/);
  });
});

describe('API and admin headers', () => {
  test('API: locked-down CSP, no caching of private data, request ids', async () => {
    const r = await get(`${API}/api/auth/me`);
    assert.equal(r.status, 401);
    assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.ok(r.headers.get('x-request-id'));
  });
  test('CMS: nonce script policy, never indexed, never framed', async () => {
    const r = await get(`${BASE}/admin/login/`);
    assert.equal(r.status, 200);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'nonce-[^']+' 'strict-dynamic'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.match(r.headers.get('x-robots-tag') || '', /noindex/);
    assert.match(await r.text(), /noindex/);
  });
});

describe('browser: zero CSP violations while using the site', () => {
  let browser; const violations = [];
  before(async () => { browser = await chromium.launch(); });
  after(() => browser?.close());
  test('home, product, estimate form and gallery run with the strict policy', async () => {
    const page = await browser.newPage();
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => { (window.__csp ||= []).push(`${e.violatedDirective} ${e.blockedURI}`); }));
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
    for (const p of ['/', '/product/cake-slice/', '/receive-an-estimate/', '/gallery/wedding/']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      const v = await page.evaluate(() => window.__csp || []);
      violations.push(...v.map((x) => `${p}: ${x}`));
    }
    // hydration happened (client router active): a client-side navigation works without a full reload
    await page.goto(`${BASE}/`);
    await page.evaluate(() => { window.__marker = 1; });
    await page.locator('footer a[href="/contact-us/"]').first().click();
    await page.waitForURL('**/contact-us/');
    assert.equal(await page.evaluate(() => window.__marker), 1, 'page did not hydrate (full reload happened)');
    assert.doesNotMatch(await page.locator('h1').first().innerText(), /can.t find/i, 'client-side navigation rendered the 404 page');
    assert.deepEqual(violations, []);
  });
});
