/**
 * Integration sweep: open EVERY admin screen (incl. one edit form per collection) and EVERY public sitemap URL in a
 * real browser with JavaScript running, and fail on any uncaught error, console error, failed API call (4xx/5xx) or a
 * screen that renders no heading. Catches broken components and missing API integrations anywhere in the UI.
 *   ADMIN_URL, BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD as for admin.test.mjs
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ADMIN = (process.env.ADMIN_URL || `${(process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '')}/admin`).replace(/\/$/, '');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const COLLECTIONS = ['services', 'products', 'categories', 'posts', 'galleries', 'testimonials', 'faqs', 'team', 'caseStudies', 'jobs', 'redirects'];
const SCREENS = ['/', '/pages', '/media', '/menus', '/seo', '/enquiries', '/quotes', '/customers', '/orders', '/payments', '/forms', '/settings', '/users', '/roles', '/audit', '/profile', ...COLLECTIONS.flatMap((c) => [`/c/${c}`, `/c/${c}/new`])];

let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser?.close());

function watch(page, problems, where) {
  page.on('pageerror', (e) => problems.push(`${where()}: uncaught ${e.message.split('\n')[0]}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${where()}: console ${m.text().slice(0, 160)}`); });
  page.on('response', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api') && r.status() >= 400 && !(r.status() === 401 && u.pathname === '/api/auth/refresh')) problems.push(`${where()}: ${r.request().method()} ${u.pathname} → ${r.status()}`); });
}

describe('admin: every screen loads cleanly', () => {
  test(`${SCREENS.length} screens + an existing record in each collection`, async () => {
    assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, 'ADMIN_EMAIL / ADMIN_PASSWORD required');
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const problems = []; let at = 'login';
    watch(page, problems, () => at);
    await page.goto(`${ADMIN}/login`);
    await page.getByLabel(/email/i).fill(process.env.ADMIN_EMAIL);
    await page.getByLabel(/password/i).fill(process.env.ADMIN_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.includes('login'));
    const screens = [...SCREENS];
    for (let i = 0; i < screens.length; i++) {
      at = screens[i];
      await page.goto(`${ADMIN}${at}`, { waitUntil: 'networkidle' });
      const h = await page.getByRole('heading').first().textContent({ timeout: 8000 }).catch(() => null);
      if (!h) problems.push(`${at}: no heading rendered`);
      if (/^\/c\/[a-zA-Z]+$/.test(at)) {
        // open the first existing record of the collection (edit form with real data)
        const href = await page.locator(`a[href*="${at}/"]:not([href$="/new"])`).first().getAttribute('href').catch(() => null);
        if (href && !screens.includes(href.replace(/^\/admin/, ''))) screens.splice(i + 1, 0, href.replace(/^\/admin/, ''));
      }
      if (at === '/pages') {
        const href = await page.locator('a[href*="/pages/"]').first().getAttribute('href').catch(() => null);
        if (href) screens.splice(i + 1, 0, href.replace(/^\/admin/, ''));
      }
    }
    assert.ok(screens.length > SCREENS.length + 8, `only ${screens.length} screens visited`);
    assert.deepEqual(problems, []);
  });
});

describe('admin: usable on phones and tablets', () => {
  test('no sideways scrolling at 390px and 768px on every main screen', async () => {
    const problems = [];
    // one sign-in (the sign-in rate limit is real), then resize
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.goto(`${ADMIN}/login`);
    await page.getByLabel(/email/i).fill(process.env.ADMIN_EMAIL);
    await page.getByLabel(/password/i).fill(process.env.ADMIN_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.includes('login'));
    for (const width of [390, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${ADMIN}/`, { waitUntil: 'networkidle' });
      if (!(await page.locator('button[aria-label="Open menu"]').isVisible())) problems.push(`${width}px: no menu button`);
      for (const s of SCREENS.filter((x) => !x.endsWith('/new'))) {
        await page.goto(`${ADMIN}${s}`, { waitUntil: 'networkidle' });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 1) problems.push(`${width}px ${s}: +${over}px`);
      }
    }
    await page.close();
    assert.deepEqual(problems, []);
  });
});

describe('website: every sitemap URL hydrates without errors', () => {
  test('all pages, JavaScript running', async () => {
    const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('aio_consent_v1', JSON.stringify({ necessary: true })); } catch {} });
    const problems = [];
    const queue = [...urls];
    await Promise.all(Array.from({ length: 4 }, async () => {
      const page = await ctx.newPage(); let at = '';
      watch(page, problems, () => at);
      while (queue.length) {
        at = queue.shift();
        await page.goto(BASE + at, { waitUntil: 'networkidle' });
        // hydrated: the Next.js App Router runtime is running
        if (!(await page.evaluate(() => Boolean(window.next?.appDir)))) problems.push(`${at}: did not hydrate`);
      }
    }));
    assert.ok(urls.length > 180);
    assert.deepEqual(problems, []);
  });
});
