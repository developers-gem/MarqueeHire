/**
 * Admin CMS end-to-end journeys against a running stack (API + SSR web + admin SPA).
 *   BASE_URL=http://localhost:3000 \
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… node --test tests/e2e/admin.test.mjs
 * Proves edits made in the CMS reach the live website without a redeploy, and drafts stay private.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ADMIN = (process.env.ADMIN_URL || `${(process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '')}/admin`).replace(/\/$/, '');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const stamp = Date.now().toString(36);
const html = async (path) => { const r = await fetch(BASE + path, { redirect: 'manual' }); return { status: r.status, text: r.status === 200 ? await r.text() : '' }; };
const eventually = async (fn, ms = 8000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { return await fn(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 300)); } } throw last; };

let browser, ctx, page;
const errors = [];
before(async () => {
  assert.ok(EMAIL && PASSWORD, 'ADMIN_EMAIL and ADMIN_PASSWORD must be set');
  browser = await chromium.launch();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
});
after(async () => {
  await browser?.close();
  // safety net: remove anything this run created if a journey failed before its own clean-up step
  try {
    const API = (process.env.API_URL || new URL(ADMIN).origin).replace(/\/$/, '');
    const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'aioeh-admin' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
    const token = (await r.json()).data?.accessToken;
    const H = { authorization: `Bearer ${token}` };
    for (const [col, q] of [['products', `e2e-champagne-flute-${stamp}`], ['redirects', `e2e-lost-page-${stamp}`], ['faqs', `E2E question ${stamp}`]]) {
      const list = (await (await fetch(`${API}/api/${col}?q=${encodeURIComponent(q)}`, { headers: H })).json()).data || [];
      for (const d of list) await fetch(`${API}/api/${col}/${d.id}`, { method: 'DELETE', headers: H });
    }
    const pages = (await (await fetch(`${API}/api/pages?q=${encodeURIComponent(stamp)}`, { headers: H })).json()).data || [];
    for (const p of pages) { await fetch(`${API}/api/pages/${p.id}/unpublish`, { method: 'POST', headers: H }); await fetch(`${API}/api/pages/${p.id}`, { method: 'DELETE', headers: H }); }
  } catch { /* best effort */ }
});

describe('admin journeys', () => {
  test('sign-in rejects a wrong password, then signs in', async () => {
    await page.goto(`${ADMIN}/`);
    await page.waitForURL(/\/login/);
    await page.getByLabel(/email/i).fill(EMAIL);
    await page.getByLabel(/password/i).fill('definitely-wrong-password');
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.getByText(/incorrect|invalid|wrong/i).first().waitFor();
    await page.getByLabel(/password/i).fill(PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.includes('login'));
    await page.getByRole('heading', { level: 1 }).first().waitFor();
  });

  const path = `/e2e-landing-${stamp}/`;
  const title = `E2E Landing ${stamp}`;

  test('create a page, edit sections, publish → live on the website', async () => {
    await page.goto(`${ADMIN}/pages`);
    await page.getByRole('button', { name: 'New page' }).click();
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('URL').fill(path);
    await page.getByRole('button', { name: 'Create draft' }).click();
    await page.waitForURL(/\/pages\/page_/);
    assert.equal((await html(path)).status, 404, 'draft is not public');

    // edit the page header section
    await page.getByRole('region', { name: 'Page sections' }).getByText('Page header').first().click();
    await page.getByLabel(/^Heading/).fill(`Live heading ${stamp}`);
    // add a CTA banner via the palette
    await page.getByRole('button', { name: 'Add section' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'CTA banner' }).click();
    await page.getByLabel(/^Heading/).fill(`Call us ${stamp}`);
    // section settings: dark background
    await page.getByRole('tab', { name: 'Section settings' }).or(page.getByRole('button', { name: 'Section settings' })).first().click();
    await page.getByLabel(/^Background/).first().selectOption('dark');
    await page.getByRole('button', { name: /^Publish/ }).click();
    await page.getByText(/Published/).first().waitFor();

    const live = await eventually(async () => { const r = await html(path); assert.equal(r.status, 200); assert.ok(r.text.includes(`Live heading ${stamp}`)); return r; });
    assert.ok(live.text.includes(`Call us ${stamp}`), 'new section rendered');
    assert.match(live.text, /<h1[^>]*>[^<]*Live heading/, 'page header is the H1');
  });

  test('draft changes stay private; preview shows them', async () => {
    await page.getByRole('region', { name: 'Page sections' }).getByText('Page header').first().click();
    await page.getByLabel(/^Heading/).fill(`Draft heading ${stamp}`);
    await page.getByRole('button', { name: /Save draft/ }).click();
    await page.getByText(/saved/i).first().waitFor();
    assert.ok(!(await html(path)).text.includes(`Draft heading ${stamp}`), 'live page unchanged by a draft save');

    const [popup] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('button', { name: 'Preview' }).click()]);
    await popup.waitForURL(/preview=/);
    await popup.getByText(`Draft heading ${stamp}`).first().waitFor();
    await popup.getByText(/preview/i).first().waitFor();
    const robots = await popup.locator('meta[name="robots"]').getAttribute('content');
    assert.match(robots || '', /noindex/);
    await popup.close();
  });

  test('upload an image to the media library', async () => {
    const file = '/tmp/e2e-upload.png';
    // 1×1 PNG
    fs.writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
    await page.goto(`${ADMIN}/media`);
    await page.getByLabel('Upload files').setInputFiles(file);
    await page.getByText(/1 file uploaded/).first().waitFor();
    await page.getByLabel('Search media').fill('e2e');
    await page.getByRole('button', { name: /e2e/i }).first().click();
    const details = page.getByRole('complementary', { name: 'Media details' });
    await details.waitFor();
    // clean up: delete the unused upload
    await details.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Deleted').first().waitFor();
  });

  test('collection CRUD: create and publish an FAQ, see it live, delete it', async () => {
    const q = `E2E question ${stamp}?`;
    await page.goto(`${ADMIN}/c/faqs/new`);
    await page.getByLabel(/^Question/).fill(q);
    await page.locator('.ProseMirror').first().fill('An answer written in the CMS.');
    await page.getByLabel(/^Group/).selectOption('marquees'); // a group shown on /faqs/
    await page.getByRole('button', { name: 'Save & publish' }).click();
    await page.waitForURL(/\/c\/faqs\/(?!new)/);
    await eventually(async () => assert.ok((await html('/faqs/')).text.includes(q)));

    await page.goto(`${ADMIN}/c/faqs`);
    await page.getByRole('button', { name: `Delete ${q}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Deleted').first().waitFor();
    await eventually(async () => assert.ok(!(await html('/faqs/')).text.includes(q)));
  });

  test('product management: create + publish → live with price and schema; edit price & SEO title; delete', async () => {
    const name = `E2E Champagne Flute ${stamp}`;
    const slug = `e2e-champagne-flute-${stamp}`;
    await page.goto(`${ADMIN}/c/products/new`);
    await page.getByLabel(/^Product name/).fill(name);
    await page.getByLabel(/^URL slug/).fill(slug);
    await page.getByRole('button', { name: 'Glassware' }).click();
    await page.getByLabel(/^How customers get it/).selectOption('online');
    await page.getByLabel(/^Hire price ex VAT/).fill('2.50');
    await page.getByRole('button', { name: 'Save & publish' }).click();
    await page.waitForURL(/\/c\/products\/(?!new)/);
    const live = await eventually(async () => { const r = await html(`/product/${slug}/`); assert.equal(r.status, 200); return r.text; });
    assert.match(live, new RegExp(name));
    assert.match(live, /€2\.50/);
    assert.match(live, /"@type":"Product"[^<]*"price":"2\.50"/);
    assert.match((await html('/product-hire/glassware/?sort=newest')).text, new RegExp(name), 'listed in its category');

    // edit: new price and an SEO title from the SEO panel
    await page.getByLabel(/^Hire price ex VAT/).fill('3.10');
    await page.getByLabel(/^SEO title/).fill(`Champagne flute hire ${stamp}`);
    // already live: a plain Save updates the published product
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText(/saved|published/i).first().waitFor();
    await eventually(async () => {
      const t = (await html(`/product/${slug}/`)).text;
      assert.match(t, /€3\.10/);
      assert.match(t, new RegExp(`<title>Champagne flute hire ${stamp}`));
    });

    await page.goto(`${ADMIN}/c/products?q=${encodeURIComponent(slug)}`);
    await page.getByRole('button', { name: `Delete ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Deleted').first().waitFor();
    await eventually(async () => assert.equal((await html(`/product/${slug}/`)).status, 404));
  });

  test('SEO: a visitor 404 shows in the 404 monitor and a 301 created there works on the site', async () => {
    const lost = `/e2e-lost-page-${stamp}/`;
    assert.equal((await html(lost)).status, 404);
    // the web server reports 404s every minute; flush now (same shared secret as revalidation)
    const secret = process.env.REVALIDATE_SECRET || 'dev-revalidate-secret';
    // the 404 is recorded when the response finishes, which can be a moment after the client has it → flush and look until it shows
    await eventually(async () => {
      assert.equal((await fetch(`${BASE}/api/v1/public/traffic-report/flush`, { method: 'POST', headers: { 'x-revalidate-secret': secret } })).status, 200);
      await page.goto(`${ADMIN}/seo`);
      await page.getByRole('tab', { name: /404 monitor/ }).click();
      await page.getByLabel('Filter 404 URLs').fill(`lost-page-${stamp}`);
      await page.getByText(lost).waitFor({ timeout: 2000 });
    }, 20000);
    await page.getByLabel(`Destination for ${lost}`).fill('/contact-us/');
    await page.getByRole('button', { name: 'Create 301' }).click();
    await page.getByText(/301 redirect created/).first().waitFor();
    await eventually(async () => {
      const r = await fetch(BASE + lost, { redirect: 'manual' });
      assert.equal(r.status, 301);
      assert.equal(new URL(r.headers.get('location'), BASE).pathname, '/contact-us/');
    });
    // clean up the redirect
    await page.goto(`${ADMIN}/c/redirects?q=${encodeURIComponent(lost)}`);
    await page.getByRole('button', { name: `Delete ${lost}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Deleted').first().waitFor();
  });

  test('settings change appears on the website', async () => {
    await page.goto(`${ADMIN}/settings/announcement`);
    const text = page.getByLabel(/^(Message|Text)/).first();
    const prev = await text.inputValue();
    await text.fill(`E2E notice ${stamp}`);
    const enabled = page.getByLabel(/Show|Enabled|Active/).first();
    const wasOn = await enabled.isChecked();
    if (!wasOn) await enabled.check();
    try {
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByText(/Settings saved/).first().waitFor();
      await eventually(async () => assert.ok((await html('/')).text.includes(`E2E notice ${stamp}`)));
    } finally {
      // always restore, even if an assertion above failed, so test text never stays on the website
      await text.fill(/^E2E notice/.test(prev) ? 'Planning a 2027 wedding? Visit Ireland’s first Marquee Event Showroom in Wexford — appointments recommended.' : prev);
      if (!wasOn) await enabled.uncheck();
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByText(/Settings saved/).first().waitFor();
    }
  });

  test('unpublish and delete the test page', async () => {
    await page.goto(`${ADMIN}/pages`);
    await page.getByLabel('Search pages').fill(stamp);
    await page.getByRole('button', { name: `Delete ${title}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete page' }).click();
    await page.getByText('Page deleted').first().waitFor();
    await eventually(async () => assert.equal((await html(path)).status, 404));
  });

  test('enquiry workflow: visitor submits → assign, follow-up, note → quote → send', async () => {
    const API = process.env.API_URL || process.env.BASE_URL || 'http://localhost:3000';
    const sub = await fetch(`${API}/api/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: `E2E Visitor ${stamp}`, email: `e2e-${stamp}@example.com`, phone: '087 123 4567', eventType: 'Wedding', eventLocation: 'Gorey', eventDate: '2027-07-10', guestCount: 120, marqueeRequirements: '9m x 21m frame marquee', additionalRequirements: 'Dance floor', message: 'E2E test', consent: true }) });
    assert.equal(sub.status, 201);
    const { reference } = (await sub.json()).data;
    await page.goto(`${ADMIN}/enquiries`);
    await page.getByLabel('Search enquiries').fill(reference);
    await page.getByRole('button', { name: `E2E Visitor ${stamp}` }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByText('9m x 21m frame marquee').waitFor();
    await drawer.getByLabel('Assigned to').selectOption({ index: 1 });
    await page.getByText('Enquiry updated').first().waitFor();
    await drawer.getByRole('tab', { name: /Notes & follow-ups/ }).click();
    await drawer.getByLabel('Follow-up note').fill('Ring about site visit');
    await drawer.getByRole('button', { name: 'Schedule' }).click();
    await drawer.getByText('Ring about site visit').waitFor();
    await drawer.getByLabel('New note').fill('Spoke to the couple');
    await drawer.getByRole('button', { name: 'Add note' }).click();
    await drawer.getByText('Spoke to the couple').waitFor();
    await drawer.getByRole('tab', { name: /History/ }).click();
    await drawer.getByText(/Assigned to/).first().waitFor();
    await drawer.getByRole('button', { name: 'Create quote' }).click();
    await page.waitForURL(/\/quotes\/[a-f0-9]{24}\/?$/);
    await page.getByLabel('Line 1 unit price').fill('3500');
    await page.getByLabel('Title').click(); // blur the price field
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Quote saved').first().waitFor();
    await page.getByRole('complementary', { name: 'Totals' }).getByText('€4,305.00').waitFor(); // 3,500 + 23% VAT on line 1 (line 2 priced at 0)
    await page.getByRole('button', { name: 'Send to customer' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Send quote' }).click();
    await page.getByText('Quote emailed to the customer').first().waitFor();
    await page.getByRole('button', { name: 'Accepted' }).click();
    await page.getByText(/enquiry marked won/).first().waitFor();
  });

  test('forgot-password screens', async () => {
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto(`${ADMIN}/login`);
    await p2.getByRole('link', { name: 'Forgot your password?' }).click();
    await p2.waitForURL(/forgot-password/);
    await p2.waitForLoadState('networkidle');
    await p2.getByLabel('Email').fill('nobody@example.com');
    const [resp] = await Promise.all([p2.waitForResponse((r) => r.url().includes('/api/auth/forgot-password')), p2.getByRole('button', { name: 'Email me a reset link' }).click()]);
    assert.equal(resp.status(), 202, `forgot-password responded ${resp.status()}: ${await resp.text()}`);
    await p2.getByText(/If an account exists/).waitFor();
    await p2.goto(`${ADMIN}/reset-password?token=${'x'.repeat(40)}`);
    await p2.getByLabel('New password', { exact: true }).fill('A-Very-Good-Password-1');
    await p2.getByLabel('Confirm new password').fill('A-Very-Good-Password-1');
    await p2.getByRole('button', { name: 'Set new password' }).click();
    await p2.getByText(/invalid or has expired/).waitFor();
    await ctx2.close();
  });

  test('no uncaught errors in the admin', () => assert.deepEqual(errors, []));
});
