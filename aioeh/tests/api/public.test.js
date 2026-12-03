// Public API integration tests against MongoDB (mongodb-memory-server), seeded with the real migrated content.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { earliestHireDate } from '#shared/money';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../../src/server/config.js';

let app, M;
before(async () => ({ app, M } = await startStack()));
after(stopStack);
const api = (p) => `/api/v1/public${p}`;

describe('content', () => {
  test('bootstrap returns site settings, menus and commerce rules', async () => {
    const r = await request(app).get(api('/bootstrap')).expect(200);
    const d = r.body.data;
    assert.equal(d.site.name, 'All in One Event Hire');
    assert.ok(d.menus.header.length >= 6);
    const product = d.menus.header.find((m) => m.label === 'Product Hire');
    assert.ok(product.mega.columns[0].items.length > 0, 'category columns are hydrated from the catalogue');
    assert.equal(d.commerce.vatRate, 23);
    assert.equal(d.payments.enabled, true);
  });

  test('every CMS page resolves, has SEO metadata and exactly one H1-capable first block', async () => {
    for (const p of await M.Page.find({ status: 'published' }).lean()) {
      const r = await request(app).get(api('/pages/by-path')).query({ path: p.path }).expect(200);
      const page = r.body.data;
      assert.ok(page.seo.title && page.seo.description, `${p.path} has title + description`);
      assert.ok(['hero', 'pageHeader'].includes(page.blocks[0].type), `${p.path} starts with a hero/page header (H1)`);
      assert.ok(page.breadcrumbs[0].href === '/');
    }
  });

  test('page paths are normalised (missing trailing slash) and unknown pages 404', async () => {
    await request(app).get(api('/pages/by-path')).query({ path: '/marquee-hire/weddings' }).expect(200);
    const r = await request(app).get(api('/pages/by-path')).query({ path: '/nope/' }).expect(404);
    assert.equal(r.body.error.code, 'not_found');
  });

  test('home page blocks are hydrated with media, products, testimonials, galleries and posts', async () => {
    const { body } = await request(app).get(api('/pages/by-path')).query({ path: '/' }).expect(200);
    const by = Object.fromEntries(body.data.blocks.map((b) => [b.type, b.data]));
    assert.ok(by.hero.media.src.startsWith('/media/') && by.hero.media.alt);
    assert.equal(by.categoryShowcase.items.length, 11);
    assert.ok(by.productShowcase.items.every((p) => p.kind === 'package'));
    assert.ok(by.testimonials.items.length > 0);
    assert.equal(by.latestPosts.items[0].slug, 'why-choose-a-marquee-wedding', 'pinned article order respected');
  });

  test('rich text is sanitised (no scripts or inline handlers)', async () => {
    for (const p of await M.BlogPost.find({ status: 'published' }).limit(20).lean()) {
      const { body } = await request(app).get(api(`/posts/${p.slug}`)).expect(200);
      assert.doesNotMatch(body.data.html, /<script|onerror=|javascript:/i);
    }
  });
});

describe('catalogue', () => {
  test('lists categories with counts', async () => {
    const { body } = await request(app).get(api('/categories')).expect(200);
    assert.equal(body.data.length, 11);
    assert.ok(body.data.every((c) => c.count > 0 && c.href.startsWith('/product-hire/')));
  });
  test('filters, sorts and paginates products', async () => {
    const { body } = await request(app).get(api('/products')).query({ category: 'chairs', sort: 'price-asc' }).expect(200);
    assert.equal(body.meta.total, 8);
    const prices = body.data.map((p) => p.priceExVatCents);
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    const p2 = await request(app).get(api('/products')).query({ limit: 10, page: 2 }).expect(200);
    assert.equal(p2.body.meta.page, 2);
    assert.equal(p2.body.data.length, 10);
  });
  test('product detail includes VAT-inclusive price and package components', async () => {
    const { body } = await request(app).get(api('/products/home-party-packages-20-people')).expect(200);
    assert.equal(body.data.priceExVatCents, 10999);
    assert.equal(body.data.priceIncVatCents, 13529); // matches the live WooCommerce total (€135.29)
    assert.ok(body.data.components.length >= 10);
  });
  test('unknown category/product return 404', async () => {
    await request(app).get(api('/products/nope')).expect(404);
    await request(app).get(api('/products')).query({ category: 'nope' }).expect(404);
  });
});

describe('forms', () => {
  const valid = { eventType: 'Wedding', guests: '150', hasDate: 'No', name: 'Test Person', phone: '053 918 4535', email: 'test@example.com', address: '1 Main St, Wexford', message: 'A garden wedding for 150 guests.', consent: true };

  test('public form definition hides internal recipients', async () => {
    const { body } = await request(app).get(api('/forms/estimate')).expect(200);
    assert.equal(body.data.notifyEmails, undefined);
    assert.equal(body.data.steps.length, 3);
  });
  test('rejects invalid submissions with field errors', async () => {
    const { body } = await request(app).post(api('/forms/estimate/submissions')).send({ ...valid, email: 'nope', consent: false }).expect(422);
    const paths = body.error.details.map((d) => d.path);
    assert.ok(paths.includes('email') && paths.includes('consent'));
  });
  test('conditional fields are required only when shown', async () => {
    const { body } = await request(app).post(api('/forms/estimate/submissions')).send({ ...valid, hasDate: 'Yes' }).expect(422);
    assert.ok(body.error.details.some((d) => d.path === 'eventDate'));
    await request(app).post(api('/forms/estimate/submissions')).send(valid).expect(201);
  });
  test('stores the submission, queues notifications and strips unknown keys', async () => {
    const before = await M.Outbox.countDocuments();
    const { body } = await request(app).post(api('/forms/estimate/submissions')).send({ ...valid, isAdmin: true }).expect(201);
    const sub = await M.Enquiry.findById(body.data.id).lean();
    assert.equal(sub.data.isAdmin, undefined);
    assert.equal(sub.data.guests, '150');
    assert.equal(sub.guestCount, 150, 'mapped onto the structured enquiry fields');
    assert.match(body.data.reference, /^ENQ-\d{4}-\d{6}$/);
    assert.ok(sub.customer, 'linked to a customer record');
    assert.equal(await M.Outbox.countDocuments(), before + 2, 'office notification + customer autoresponder');
  });
  test('honeypot submissions are accepted silently but not stored', async () => {
    const before = await M.Enquiry.countDocuments();
    await request(app).post(api('/forms/contact/submissions')).send({ company_website: 'spam.example' }).expect(201);
    assert.equal(await M.Enquiry.countDocuments(), before);
  });
});

describe('basket & checkout (request-to-book)', () => {
  const details = { firstName: 'Aoife', lastName: 'Byrne', email: 'aoife@example.com', phone: '087 123 4567', address1: '1 Quay St', town: 'Wexford', county: 'Wexford', eircode: 'Y35 F4C2', terms: true };

  test('full flow: add, change, hire date rules, checkout, view order', async () => {
    const agent = request.agent(app);
    const pkg = await M.Product.findOne({ slug: 'home-party-packages-20-people' }).lean();
    const add = await agent.post(api('/basket/items')).send({ productId: pkg._id, qty: 2 }).expect(201);
    assert.equal(add.body.data.count, 2);
    assert.equal(add.body.data.totals.total, 2 * 13529);
    const itemId = add.body.data.items[0].id;
    await agent.patch(api(`/basket/items/${itemId}`)).send({ qty: 1 }).expect(200);

    const tooSoon = new Date().toISOString().slice(0, 10);
    const bad = await agent.put(api('/basket/hire')).send({ hireDate: tooSoon, fulfilment: 'collection' }).expect(422);
    assert.match(bad.body.error.message, /notice/);
    await agent.put(api('/basket/hire')).send({ hireDate: '2026-12-25', fulfilment: 'collection' }).expect(422); // blackout
    const ok = earliestHireDate(new Date(), 48);
    await agent.put(api('/basket/hire')).send({ hireDate: ok === '2026-12-25' || ok === '2026-12-26' ? '2026-12-28' : ok, fulfilment: 'delivery' }).expect(200);

    await agent.post(api('/checkout')).send({ ...details, eircode: 'bad' }).expect(422);
    const done = await agent.post(api('/checkout')).send(details).expect(201);
    assert.match(done.body.data.orderNumber, /^AIO-W-\d{4}-\d{6}$/);
    const order = await agent.get(api(`/orders/${done.body.data.orderNumber}`)).query({ t: done.body.data.viewToken }).expect(200);
    assert.equal(order.body.data.status, 'pending_confirmation');
    assert.equal(order.body.data.totals.total, 13529);
    await agent.get(api(`/orders/${done.body.data.orderNumber}`)).query({ t: 'wrong' }).expect(404);
    const after = await agent.get(api('/basket')).expect(200);
    assert.equal(after.body.data.count, 0, 'basket cleared after checkout');
  });

  test('price-on-request items go on a quote request (never priced); client prices are ignored', async () => {
    const agent = request.agent(app);
    const por = await M.Product.findOne({ orderMode: 'quote' }).lean();
    const q = await agent.post(api('/basket/items')).send({ productId: por._id, qty: 1 }).expect(201);
    assert.equal(q.body.data.quoteItems.length, 1);
    assert.equal(q.body.data.quoteItems[0].unitPriceExVatCents, null);
    assert.equal(q.body.data.charges.priceToBeConfirmed, true);
    await agent.delete(api(`/basket/items/${q.body.data.quoteItems[0].id}`)).expect(200);
    const chair = await M.Product.findOne({ slug: 'chivari-limewash-with-ivory-pad' }).lean();
    const r = await agent.post(api('/basket/items')).send({ productId: chair._id, qty: 10, unitPriceExVatCents: 1 }).expect(201);
    assert.equal(r.body.data.totals.subtotalExVat, 5500);
  });
  test('empty basket cannot check out', async () => {
    await request(app).post(api('/checkout')).send(details).expect(409);
  });
});

// payments: see tests/payments.test.js (sandbox gateway, webhooks, verification, refunds, payment links)


describe('SEO plumbing', () => {
  test('legacy URLs resolve to redirects (exact, query and prefix rules)', async () => {
    const cases = { '/company/': '/about-us/', '/long-term-hire/': '/marquee-hire/long-term-hire/', '/product-category/product-hire/chairs/': '/product-hire/chairs/', '/?page_id=432': '/marquee-hire/wedding-packages/', '/testimonial/aoife/': '/testimonials/', '/576/': '/news/biggest-ploughing-ever-for-all-in-one/' };
    for (const [from, to] of Object.entries(cases)) {
      const { body } = await request(app).get(api('/redirects/resolve')).query({ path: from }).expect(200);
      assert.equal(body.data?.to, to, from);
    }
    const img = await request(app).get(api('/redirects/resolve')).query({ path: '/wp-content/uploads/2019/01/Cawley-Wedding-24-1024x768.jpg' });
    assert.match(img.body.data.to, /^\/media\/.+cawley-wedding-24\.webp$/);
    const unknownImg = await request(app).get(api('/redirects/resolve')).query({ path: '/wp-content/uploads/2001/01/nope.jpg' });
    assert.equal(unknownImg.body.data.code, 410);
    const gone = await request(app).get(api('/redirects/resolve')).query({ path: '/test-page/' });
    assert.equal(gone.body.data.code, 410);
  });
  test('every redirect target exists (no redirects into 404s)', async () => {
    const broken = [];
    for (const r of await M.Redirect.find({ code: { $ne: 410 } }).lean()) {
      const res = await request(app).get(api('/pages/by-path')).query({ path: r.to });
      if (res.status === 200) continue;
      const [, kind, slug] = /^\/(news|product-hire|product|careers|gallery)\/([^/]+)\/$/.exec(r.to) || [];
      const ep = { news: `/posts/${slug}`, 'product-hire': `/categories/${slug}`, product: `/products/${slug}`, careers: `/jobs/${slug}`, gallery: `/galleries/${slug}` }[kind];
      const ok = ['/basket/', '/sitemap.xml', '/pay-online/confirmation/'].includes(r.to) || (ep && (await request(app).get(api(ep))).status === 200);
      if (!ok) broken.push(`${r.from} -> ${r.to}`);
    }
    assert.deepEqual(broken, []);
  });
  test('sitemap.xml lists pages, products, galleries and posts; robots points to it', async () => {
    const xml = (await request(app).get(api('/sitemap.xml')).expect(200)).text;
    for (const p of ['/marquee-hire/weddings/', '/product/home-party-packages-20-people/', '/gallery/wedding/', '/news/why-choose-a-marquee-wedding/']) assert.ok(xml.includes(p), p);
    assert.ok(!xml.includes('/receive-an-estimate/thank-you/'), 'noindex pages excluded');
    const robots = (await request(app).get(api('/robots.txt')).expect(200)).text;
    assert.match(robots, /Sitemap: .*\/sitemap\.xml/);
  });
  test('search finds pages, products and news', async () => {
    const { body } = await request(app).get(api('/search')).query({ q: 'wedding' }).expect(200);
    const types = new Set(body.data.items.map((i) => i.type));
    assert.ok(types.has('Page') && types.has('News'));
  });
});

describe('media', () => {
  test('serves resized WebP variants and blocks path traversal', async () => {
    // own fixture: migrated photographs are not in git (README → Migrated media), so the test must not depend on them
    const dir = path.join(config.STORAGE_DIR, 'media', 'test-fixtures');
    const file = path.join(dir, `resize-${process.pid}.webp`);
    fs.mkdirSync(dir, { recursive: true });
    await sharp({ create: { width: 2000, height: 1300, channels: 3, background: '#3b0083' } }).webp({ quality: 90 }).toFile(file);
    try {
      const r = await request(app).get(`/media/test-fixtures/${path.basename(file)}`).query({ w: 640 }).expect(200);
      assert.equal(r.headers['content-type'], 'image/webp');
      assert.equal((await sharp(r.body).metadata()).width, 640);
      await request(app).get('/media/..%2f..%2fpackage.json').expect(404);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(path.join(config.STORAGE_DIR, 'cache', 'test-fixtures'), { recursive: true, force: true });
    }
  });
});
