/**
 * SEO rendering + URL preservation against a running stack.
 *  - every row of docs/seo/url-map.csv behaves as mapped (kept → 200 at the same URL; redirected → ONE 301 to a 200; 410 stays 410)
 *  - key templates render meaningful content with JavaScript DISABLED (what a non-rendering crawler sees)
 *  - per-template head tags and structured data
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const OLD = 'https://www.marqueehire.ie';
const get = (p) => fetch(BASE + p, { redirect: 'manual' });

function parseCsv(t) {
  const rows = []; let row = []; let c = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(c); c = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(c); rows.push(row); row = []; c = ''; } else c += ch;
  }
  const [h, ...b] = rows.filter((r) => r.length > 3);
  return b.map((r) => Object.fromEntries(h.map((k, i) => [k.replace(/^﻿/, ''), r[i]])));
}

describe('URL mapping file is honoured by the new site', () => {
  const rows = parseCsv(fs.readFileSync(new URL('../../docs/seo/url-map.csv', import.meta.url), 'utf8'));
  test('mapping covers the audited URLs', () => assert.ok(rows.length >= 300, `${rows.length} rows`));
  test('kept URLs → 200, redirected URLs → one 301 to a 200, retired → 410', async () => {
    const problems = [];
    const queue = rows.filter((r) => /^(Keep URL|301 redirect|410 Gone)/.test(r.migration_action));
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const r = queue.shift();
        const p = r.existing_url.replace(OLD, '');
        const res = await get(p);
        if (r.migration_action === 'Keep URL') { if (res.status !== 200) problems.push(`${p}: expected 200, got ${res.status}`); continue; }
        if (r.migration_action === '410 Gone') { if (res.status !== 410) problems.push(`${p}: expected 410, got ${res.status}`); continue; }
        if (res.status !== 301) { problems.push(`${p}: expected 301, got ${res.status}`); continue; }
        const loc = new URL(res.headers.get('location'), BASE);
        const expected = r.new_url.replace(OLD, '');
        if (`${loc.pathname}${loc.search}` !== expected) problems.push(`${p}: → ${loc.pathname}${loc.search}, map says ${expected}`);
        const final = await get(`${loc.pathname}${loc.search}`);
        if (final.status !== 200) problems.push(`${p}: target ${loc.pathname} returns ${final.status} (chain or broken)`);
      }
    }));
    assert.deepEqual(problems, []);
  });
  test('unknown old URLs are NOT sent to the homepage', async () => {
    const r = await get('/some-page-that-never-existed-xyz/');
    assert.equal(r.status, 404);
  });
});

describe('content is server-rendered (JavaScript disabled)', () => {
  let browser; let ctx;
  before(async () => { browser = await chromium.launch(); ctx = await browser.newContext({ javaScriptEnabled: false }); });
  after(() => browser?.close());
  for (const [label, path, h1] of [
    ['homepage', '/', /marquee/i],
    ['service landing', '/marquee-hire/weddings/', /\S/],
    ['product category', '/product-hire/glassware/', /glassware/i],
    ['product', '/product/cake-slice/', /cake slice/i],
    ['news index page 2', '/news/?page=2', /news/i],
    ['contact', '/contact-us/', /\S/],
  ]) {
    test(`${label}: H1, body copy, navigation and links without JS`, async () => {
      const page = await ctx.newPage();
      const res = await page.goto(BASE + path);
      assert.equal(res.status(), 200);
      assert.match(await page.locator('h1').first().innerText(), h1);
      const words = (await page.locator('main').innerText()).split(/\s+/).filter(Boolean).length;
      assert.ok(words >= 40, `${path}: only ${words} words without JS`);
      assert.ok(await page.locator('nav a[href="/marquee-hire/"]').count(), 'navigation is plain links in the HTML');
      assert.ok(await page.locator('main a[href^="/"]').count() > 0, 'crawlable internal links');
      await page.close();
    });
  }
});

describe('head tags and structured data per template', () => {
  const ld = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const head = (html, re) => (re.exec(html) || [])[1];
  test('homepage: Organization + LocalBusiness + WebSite', async () => {
    const types = ld(await (await get('/')).text()).map((x) => x['@type']);
    for (const t of ['Organization', 'LocalBusiness', 'WebSite']) assert.ok(types.includes(t), `missing ${t}`);
  });
  test('product: Product with Offer in EUR + BreadcrumbList', async () => {
    const items = ld(await (await get('/product/cake-slice/')).text());
    const p = items.find((x) => x['@type'] === 'Product');
    assert.equal(p.offers.priceCurrency, 'EUR');
    assert.ok(items.some((x) => x['@type'] === 'BreadcrumbList'));
  });
  test('news article: Article with dates and publisher', async () => {
    const idx = await (await get('/news/')).text();
    const href = /href="(\/news\/[a-z0-9-]+\/)"/.exec(idx)[1];
    const a = ld(await (await get(href)).text()).find((x) => x['@type'] === 'Article');
    assert.ok(a.headline && a.datePublished && a.publisher);
  });
  test('pagination: page-specific title + self canonical; filtered views noindex', async () => {
    const p2 = await (await get('/news/?page=2')).text();
    assert.match(head(p2, /<title>([^<]+)/), /Page 2/);
    assert.match(head(p2, /<link rel="canonical" href="([^"]+)"/), /\/news\/\?page=2$/);
    const filtered = await (await get('/product-hire/?sort=price-asc')).text();
    assert.match(head(filtered, /<meta name="robots" content="([^"]+)"/), /^noindex/);
  });
  test('Open Graph + Twitter on a content page', async () => {
    const h = await (await get('/marquee-hire/weddings/')).text();
    for (const re of [/property="og:title"/, /property="og:image"/, /property="og:url"/, /name="twitter:card"/, /name="twitter:title"/]) assert.match(h, re);
  });
  test('robots.txt + sitemap', async () => {
    const r = await (await get('/robots.txt')).text();
    assert.match(r, /^Sitemap: /m);
    assert.doesNotMatch(r, /^Disallow: \/\s*$/m);
    const sm = await get('/sitemap.xml');
    assert.match(sm.headers.get('content-type'), /xml/);
    assert.doesNotMatch(await sm.text(), /\/basket\/|\/checkout\/|__preview/);
  });
});
