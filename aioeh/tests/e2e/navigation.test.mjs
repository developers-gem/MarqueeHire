/**
 * Client-side navigation (after hydration) renders the same content as a full page load, for every kind of route:
 * CMS pages (catch-all), typed routes (catalogue, product, news, galleries) and the homepage.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

describe('client-side navigation', () => {
  let browser; let page; const errors = [];
  before(async () => { browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.on('pageerror', (e) => errors.push(e.message)); });
  after(() => browser?.close());

  const targets = ['/contact-us/', '/about-us/', '/marquee-hire/weddings/', '/product-hire/', '/product-hire/glassware/', '/product/cake-slice/', '/news/', '/gallery/', '/testimonials/', '/faqs/', '/'];
  test('every route type renders its own H1 via the client router (no full reload, no 404)', async () => {
    const expected = {};
    for (const t of targets) {
      const html = await (await fetch(BASE + t)).text();
      expected[t] = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)[1].replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    }
    await page.goto(`${BASE}/sitemap/`);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => { window.__spa = 1; });
    for (const t of targets) {
      // exactly what a <Link> click does: a client-side App Router navigation (RSC payload, no document request)
      await page.evaluate((href) => window.next.router.push(href), t);
      await page.waitForURL(`${BASE}${t}`);
      await page.waitForFunction((want) => document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim() === want, expected[t], { timeout: 8000 }).catch(() => {});
      const h1 = (await page.locator('h1').first().innerText()).replace(/\s+/g, ' ').trim();
      assert.doesNotMatch(h1, /can.t find/i, `${t} rendered the 404 page on client navigation`);
      assert.equal(h1.toLowerCase(), expected[t].toLowerCase(), `${t}: client H1 differs from server H1`);
    }
    assert.equal(await page.evaluate(() => window.__spa), 1, 'a full page reload happened');
    assert.deepEqual(errors, []);
  });
});
