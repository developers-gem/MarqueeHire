/**
 * Responsive layout matrix + browser engines.
 *  - 7 widths from 320px (small Android) to 1920px (desktop) on 8 key templates: no horizontal overflow,
 *    the right navigation for the width, readable body text, tap-sized controls on touch widths, images inside their boxes.
 *  - Every installed Playwright engine (Chromium always; Firefox and WebKit when installed — CI installs all three).
 *    Set E2E_BROWSERS=chromium,firefox,webkit to require specific engines (missing ones then fail instead of skipping).
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pw = require('playwright');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const REQUIRED = (process.env.E2E_BROWSERS || '').split(',').filter(Boolean);
const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1920];
const PAGES = ['/', '/marquee-hire/weddings/', '/product-hire/glassware/', '/product/cake-slice/', '/news/', '/gallery/wedding/', '/receive-an-estimate/', '/basket/'];

async function launch(name) {
  try { return await pw[name].launch(); } catch (e) {
    if (REQUIRED.includes(name)) throw new Error(`${name} is required (E2E_BROWSERS) but cannot launch: ${e.message.split('\n')[0]}`);
    return null;
  }
}

for (const engine of ['chromium', 'firefox', 'webkit']) {
  describe(`${engine}`, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    test('layout matrix: 7 widths × 8 templates', async (t) => {
      if (!browser) return t.skip(`${engine} not installed in this environment (CI installs it)`);
      const problems = [];
      for (const width of WIDTHS) {
        const ctx = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024, isMobile: engine !== 'firefox' && width < 768 });
        await ctx.addInitScript(() => { try { localStorage.setItem('aio_consent_v1', JSON.stringify({ necessary: true })); } catch {} });
        const page = await ctx.newPage();
        for (const p of PAGES) {
          await page.goto(BASE + p, { waitUntil: 'load' });
          await page.waitForTimeout(150);
          const r = await page.evaluate(() => {
            const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
            // body copy = paragraphs of real sentences (eyebrows/labels are intentionally small)
            const sizes = [...document.querySelectorAll('main p')].filter((x) => vis(x) && x.textContent.trim().length > 60).map((x) => parseFloat(getComputedStyle(x).fontSize)).sort((a, b) => a - b);
            const body = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 16;
            const small = [...document.querySelectorAll('main button, main a.btn, header button')].filter(vis).filter((b) => { const x = b.getBoundingClientRect(); return x.width > 0 && (x.height < 24 || x.width < 24); }).map((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 30));
            const clipped = (el) => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n); if (/(hidden|auto|scroll|clip)/.test(o.overflowX)) return true; } return false; };
            const wide = [...document.querySelectorAll('main img')].filter(vis).filter((i) => { const x = i.getBoundingClientRect(); return x.left < window.innerWidth && x.right > window.innerWidth + 1 && !clipped(i); }).length;
            return {
              overflow: document.documentElement.scrollWidth - window.innerWidth,
              menuButton: vis(document.querySelector('button[aria-label="Open menu"]')),
              mainNav: vis(document.querySelector('nav[aria-label="Main"]')),
              h1: vis(document.querySelector('h1')),
              body, small, wide,
            };
          });
          const where = `${width}px ${p}`;
          if (r.overflow > 1) problems.push(`${where}: horizontal overflow +${r.overflow}px`);
          if (!r.h1) problems.push(`${where}: H1 not visible`);
          if (width < 1280 && !r.menuButton) problems.push(`${where}: no menu button`);
          if (width >= 1280 && !r.mainNav) problems.push(`${where}: main navigation hidden`);
          if (r.body < 14) problems.push(`${where}: body text ${r.body}px`);
          if (width < 1024 && r.small.length) problems.push(`${where}: controls under 24px: ${r.small.slice(0, 3).join(', ')}`);
          if (r.wide) problems.push(`${where}: ${r.wide} image(s) wider than the viewport`);
        }
        await ctx.close();
      }
      assert.deepEqual(problems, []);
    });

    test('core journey works: navigate, open a product, add to basket', async (t) => {
      if (!browser) return t.skip(`${engine} not installed in this environment (CI installs it)`);
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
      await ctx.addInitScript(() => { try { localStorage.setItem('aio_consent_v1', JSON.stringify({ necessary: true })); } catch {} });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${BASE}/product/cake-slice/`, { waitUntil: 'networkidle' });
      await page.getByRole('main').getByRole('button', { name: 'Add to basket', exact: true }).first().click();
      await page.getByRole('link', { name: /basket/i }).first().waitFor();
      await page.goto(`${BASE}/basket/`, { waitUntil: 'networkidle' });
      await page.getByText('Cake Slice').first().waitFor();
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  });
}
