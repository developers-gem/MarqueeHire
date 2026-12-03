/**
 * End-to-end suite against a running stack (API + SSR web).
 *   BASE_URL=http://localhost:3000 node --test tests/e2e/
 * Uses the pre-installed Playwright browser and axe-core for accessibility.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

const get = (path, opts = {}) => fetch(BASE + path, { redirect: 'manual', ...opts });
const textOf = (h, re) => (re.exec(h) || [])[1];

// ------------------------------------------------------------------ server-rendered HTML crawl
describe('SSR crawl: every sitemap URL and every internal link', () => {
  let urls = [];
  const pages = new Map();
  before(async () => {
    const xml = await (await get('/sitemap.xml')).text();
    urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    const extra = ['/search?q=wedding', '/basket/', '/checkout/', '/sitemap/', '/receive-an-estimate/thank-you/'];
    const queue = [...new Set([...urls, ...extra])];
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const p = queue.shift();
        const r = await get(p);
        pages.set(p, { status: r.status, html: r.status === 200 ? await r.text() : '' });
      }
    }));
  });

  test('sitemap is populated', () => assert.ok(urls.length > 180, `${urls.length} URLs`));

  test('all pages render 200 with complete SSR content and SEO tags', () => {
    const problems = [];
    const titles = new Map();
    for (const [p, { status, html }] of pages) {
      if (status !== 200) { problems.push(`${p}: HTTP ${status}`); continue; }
      const h1s = (html.match(/<h1[\s>]/g) || []).length;
      if (h1s !== 1) problems.push(`${p}: ${h1s} <h1>`);
      const title = textOf(html, /<title>([^<]+)<\/title>/);
      if (!title) problems.push(`${p}: no <title>`);
      if (!/<meta name="description" content="[^"]{30,}/.test(html)) problems.push(`${p}: weak/missing meta description`);
      if (!p.startsWith('/search') && !/<link rel="canonical" href="[^"]+"/.test(html)) problems.push(`${p}: no canonical`);
      if (!/<meta property="og:title"/.test(html)) problems.push(`${p}: no og:title`);
      const imgsNoAlt = [...html.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/g)].length;
      if (imgsNoAlt) problems.push(`${p}: ${imgsNoAlt} <img> without alt`);
      if (title && !/noindex/.test(html)) titles.set(title, [...(titles.get(title) || []), p]);
    }
    for (const [t, ps] of titles) if (ps.length > 1 && !ps.every((x) => x.startsWith('/news/?'))) problems.push(`duplicate title "${t}": ${ps.join(', ')}`);
    assert.deepEqual(problems, []);
  });

  test('noindex on utility pages, index on content pages', () => {
    assert.match(pages.get('/basket/').html, /<meta name="robots" content="noindex/);
    assert.match(pages.get('/receive-an-estimate/thank-you/').html, /noindex/);
    assert.match(pages.get('/marquee-hire/weddings/').html, /<meta name="robots" content="index, follow/);
  });

  test('every internal link on every page resolves (200, or a single redirect to a 200)', async () => {
    const links = new Set();
    for (const { html } of pages.values()) {
      for (const m of html.matchAll(/<a\b[^>]*href="(\/[^"#]*)"/g)) links.add(m[1].replace(/&amp;/g, '&'));
    }
    const broken = [];
    const list = [...links];
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (list.length) {
        const l = list.shift();
        let r = await get(l);
        if (r.status === 301 || r.status === 302) r = await get(new URL(r.headers.get('location'), BASE).pathname + (new URL(r.headers.get('location'), BASE).search || ''));
        if (r.status !== 200) broken.push(`${l} → ${r.status}`);
      }
    }));
    assert.deepEqual(broken, [], `${links.size} unique internal links checked`);
  });

  test('structured data is present where expected', () => {
    assert.match(pages.get('/').html, /"@type":"LocalBusiness"/);
    assert.match(pages.get('/product/chivari-limewash-with-ivory-pad/').html, /"@type":"Product".*"valueAddedTaxIncluded":false/s);
    assert.match(pages.get('/faqs/').html, /"@type":"FAQPage"/);
    assert.match(pages.get('/news/why-choose-a-marquee-wedding/').html, /"@type":"Article"/);
    assert.match(pages.get('/marquee-hire/weddings/').html, /"@type":"BreadcrumbList"/);
  });
});

describe('legacy URL migration (from the approved URL map)', () => {
  test('a representative set of old URLs 301 to live pages, 410 where retired', async () => {
    const csv = fs.readFileSync(new URL('../../docs/plan/url-inventory-and-redirect-map.csv', import.meta.url), 'utf8').split('\n').slice(1);
    const rows = csv.map((l) => l.match(/^[^,]*,(https?:\/\/[^,]+),/)?.[1]).filter(Boolean).map((u) => new URL(u).pathname + new URL(u).search);
    const sample = [...new Set(rows)].filter((p) => p !== '/');
    const failures = [];
    for (const p of sample) {
      let r = await get(p);
      let hops = 0;
      while ((r.status === 301 || r.status === 302) && hops < 3) {
        hops++;
        const loc = new URL(r.headers.get('location'), BASE);
        r = await get(loc.pathname + loc.search);
      }
      if (![200, 410].includes(r.status)) failures.push(`${p} → ${r.status}`);
      if (hops > 2) failures.push(`${p}: ${hops} hops`);
    }
    assert.deepEqual(failures, [], `${sample.length} legacy URLs checked`);
    assert.equal((await get('/test-page/')).status, 410);
    assert.equal((await get('/company/')).headers.get('location'), '/about-us/');
  });
});

// ------------------------------------------------------------------ browser journeys
describe('browser journeys (desktop 1440)', () => {
  let browser, ctx, page;
  const errors = [];
  before(async () => {
    browser = await chromium.launch();
    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => localStorage.setItem('aio_consent_v1', JSON.stringify({ necessary: true })));
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource.*(404|410)/.test(m.text()) && errors.push(m.text()));
  });
  after(async () => browser?.close());
  const open = async (p) => { await page.goto(BASE + p, { waitUntil: 'networkidle' }); await page.waitForTimeout(300); };

  test('mega menu: keyboard + Escape, links navigate client-side', async () => {
    await open('/');
    const trigger = page.getByRole('button', { name: 'Marquee Hire' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    await page.getByRole('link', { name: /^Weddings/ }).first().waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await page.getByRole('button', { name: 'Product Hire' }).click();
    await page.getByRole('link', { name: /^Chairs/ }).first().click();
    await page.waitForURL('**/product-hire/chairs/');
    await page.getByRole('heading', { level: 1, name: 'Chairs hire' }).waitFor();
  });

  test('search dialog → results page', async () => {
    await open('/');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Search marquees, products and news').fill('glass');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/search?q=glass');
    assert.ok((await page.locator('main li').count()) > 3);
  });

  test('testimonial carousel and gallery lightbox are operable', async () => {
    await open('/');
    const region = page.locator('section[aria-labelledby="home-testimonials-title"]');
    await region.scrollIntoViewIfNeeded();
    await region.getByRole('button', { name: 'Next' }).click();
    await page.waitForTimeout(500);
    assert.equal(await region.getByRole('button', { name: 'Previous' }).isEnabled(), true);
    await open('/gallery/wedding/');
    await page.getByRole('button', { name: /^Open image 1:/ }).click();
    const dialog = page.getByRole('dialog', { name: /Wedding/ });
    await dialog.waitFor();
    await page.keyboard.press('ArrowRight');
    assert.match(await dialog.textContent(), /2 \/ \d+/);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  });

  test('estimate form: per-step validation, conditional field, successful submission', async () => {
    await open('/receive-an-estimate/?type=Wedding');
    assert.equal(await page.getByLabel(/What type of event/).inputValue(), 'Wedding', 'prefilled from query string');
    await page.getByRole('button', { name: /Continue/ }).click();
    await page.getByText('How many people will be attending? is required').waitFor({ timeout: 5000 });
    await page.getByLabel(/How many people/).fill('180');
    await page.getByLabel('Yes').check();
    await page.getByLabel(/When does your event start/).fill('2027-06-12');
    await page.getByLabel(/How many days/).fill('2');
    await page.getByRole('button', { name: /Continue/ }).click();
    await page.getByLabel(/Full name/).fill('E2E Tester');
    await page.getByLabel(/Phone number/).fill('053 918 4535');
    await page.getByLabel(/Email address/).fill('e2e@example.com');
    await page.getByLabel(/^Address/).fill('Clonard Road, Wexford');
    await page.getByRole('button', { name: /Continue/ }).click();
    await page.getByLabel(/describe your event/).fill('E2E test enquiry — garden wedding with glass marquee.');
    await page.getByRole('button', { name: /Send my enquiry/ }).click();
    await page.getByText('Please confirm to continue').waitFor(); // consent is mandatory
    await page.getByLabel(/I agree that All in One Event Hire may use these details/).check();
    await page.getByRole('button', { name: /Send my enquiry/ }).click();
    await page.getByRole('status').getByText(/Thank you/).waitFor({ timeout: 5000 });
  });

  test('contact form shows accessible inline errors', async () => {
    await open('/contact-us/');
    await page.getByLabel(/Email address/).fill('not-an-email');
    await page.getByRole('button', { name: 'Send message' }).click();
    const email = page.getByLabel(/Email address/);
    assert.equal(await email.getAttribute('aria-invalid'), 'true');
    await page.getByText('Enter a valid email address').waitFor({ timeout: 5000 });
  });

  test('order online: add package → basket → hire dates → checkout → confirmation', async () => {
    await open('/product-hire/party-packages/');
    await page.getByRole('button', { name: 'Add to basket: Home Party Packages-20 people' }).click();
    await page.getByRole('status').getByText('Added to your basket').waitFor();
    assert.equal(await page.getByRole('link', { name: /Basket, 1 items/ }).count(), 1);
    await open('/basket/');
    await page.getByRole('button', { name: /Continue to checkout/ }).click();
    await page.getByText('Choose your hire start date').waitFor({ timeout: 5000 });
    const min = await page.getByLabel(/^Start/).getAttribute('min');
    const d = new Date(`${min}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 40);
    await page.getByLabel(/^Start/).fill(d.toISOString().slice(0, 10));
    await page.getByRole('button', { name: /Continue to checkout/ }).click();
    await page.waitForURL('**/checkout/');
    await page.getByRole('button', { name: /Send order request/ }).click();
    await page.getByText('First name is required').waitFor({ timeout: 5000 });
    await page.getByLabel(/First name/).fill('Aoife');
    await page.getByLabel(/Last name/).fill('Tester');
    await page.getByLabel(/Email address/).fill('aoife@example.com');
    await page.getByLabel(/^Phone/).fill('087 123 4567');
    await page.getByLabel(/Street address/).fill('1 Main Street');
    await page.getByLabel(/Town \/ city/).fill('Wexford');
    await page.getByLabel(/^Eircode/).fill('Y35 F4C2');
    await page.getByLabel(/agree to the hire terms/).check();
    await page.getByRole('button', { name: /Send order request/ }).click();
    await page.waitForURL(/\/order\/AIO-W-\d{4}-\d{6}\/confirmation\//);
    await page.getByRole('heading', { name: /Thank you, Aoife/ }).waitFor({ timeout: 5000 });
  });

  test('pay online keeps the existing payment page while the new provider awaits approval', async () => {
    await open('/pay-online/');
    const link = page.getByRole('link', { name: /Continue to secure payment/ });
    await link.waitFor({ timeout: 5000 });
    assert.match(await link.getAttribute('href'), /^https:\/\/.+payment/);
  });

  test('custom 404 page with recovery links', async () => {
    const r = await page.goto(`${BASE}/this-does-not-exist/`);
    assert.equal(r.status(), 404);
    await page.getByRole('heading', { name: 'We can’t find that page' }).waitFor({ timeout: 5000 });
  });

  test('no uncaught errors or console errors during the journeys', () => assert.deepEqual(errors, []));
});

describe('responsive & mobile (iPhone 13)', () => {
  let browser, page;
  before(async () => {
    browser = await chromium.launch();
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    await ctx.addInitScript(() => localStorage.setItem('aio_consent_v1', JSON.stringify({ necessary: true })));
    page = await ctx.newPage();
  });
  after(async () => browser?.close());

  test('no horizontal overflow on key templates at 390px', async () => {
    const offenders = [];
    for (const p of ['/', '/marquee-hire/weddings/', '/product-hire/', '/product-hire/chairs/', '/product/chivari-limewash-with-ivory-pad/', '/gallery/wedding/', '/testimonials/', '/news/', '/news/why-choose-a-marquee-wedding/', '/contact-us/', '/receive-an-estimate/', '/pay-online/', '/marquee-hire/wedding-packages/', '/basket/']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) offenders.push(`${p}: +${over}px`);
    }
    assert.deepEqual(offenders, []);
  });

  test('mobile navigation drawer: open, expand group, navigate, Escape closes', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Get an estimate' }).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Open menu' }).click();
    const nav = page.getByRole('dialog', { name: 'Menu' });
    await nav.getByRole('button', { name: 'Product Hire' }).click();
    await nav.getByRole('link', { name: 'Glassware' }).click();
    await page.waitForURL('**/product-hire/glassware/');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#mobile-nav').evaluate((el) => getComputedStyle(el.parentElement).visibility), 'hidden');
  });
});

describe('accessibility (axe-core, WCAG 2.2 AA rules)', () => {
  let browser, page;
  before(async () => {
    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => localStorage.setItem('aio_consent_v1', JSON.stringify({ necessary: true })));
    // offscreen sections use content-visibility:auto (performance); render them all from the start so axe samples real colours
    await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.cv-auto{content-visibility:visible!important}'; document.head.appendChild(st); }));
    page = await ctx.newPage();
  });
  after(async () => browser?.close());

  test('no serious or critical violations on key templates', async () => {
    const report = [];
    for (const p of ['/', '/marquee-hire/weddings/', '/marquee-hire/wedding-packages/', '/product-hire/chairs/', '/product/home-party-packages-20-people/', '/gallery/wedding/', '/testimonials/', '/news/why-choose-a-marquee-wedding/', '/contact-us/', '/receive-an-estimate/', '/pay-online/', '/faqs/']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } });
      await page.waitForTimeout(1200);
      await page.addScriptTag({ content: AXE });
      const res = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }));
      for (const v of res.violations.filter((x) => ['serious', 'critical'].includes(x.impact))) report.push(`${p}: [${v.impact}] ${v.id} — ${v.nodes.length} node(s): ${v.nodes[0].target.join(' ')}`);
    }
    assert.deepEqual(report, []);
  });
});
