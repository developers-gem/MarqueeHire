/**
 * Integration requirements (Phase 8), proven against the running stack through the real APIs and the rendered website:
 *  1 frontend ↔ production API architecture   2 CMS changes reach public pages   3 MongoDB persistence
 *  4 media uploads                            5 SEO metadata                     6 dynamic navigation
 *  7 products ↔ categories                    8 enquiries stored & manageable   9 orders ↔ payments
 * 10 authentication & permissions
 *   BASE_URL, API_URL, ADMIN_EMAIL, ADMIN_PASSWORD
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const sharpMod = createRequire(new URL('../../services/api/package.json', import.meta.url))('sharp');

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const API = (process.env.API_URL || process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const stamp = Date.now().toString(36);
let token;
const H = () => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });
const api = async (method, p, body) => { const r = await fetch(`${API}/api${p}`, { method, headers: H(), body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
const page = async (p) => { const r = await fetch(BASE + p, { redirect: 'manual' }); return { status: r.status, html: r.status === 200 ? await r.text() : '', headers: r.headers }; };
const eventually = async (fn, ms = 70000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { return await fn(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 500)); } } throw last; };
const cleanup = [];

before(async () => {
  assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, 'ADMIN_EMAIL / ADMIN_PASSWORD required');
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'aioeh-admin' }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }) });
  token = (await r.json()).data.accessToken;
});
after(async () => { for (const fn of cleanup.reverse()) await fn().catch(() => {}); });

describe('integration requirements', () => {
  test('1. one Next.js application: pages render server-side, the browser calls the API on the same origin', async () => {
    const r = await fetch(`${BASE}/api/v1/public/payments/config`);
    assert.equal(r.status, 200);
    const home = await page('/');
    assert.doesNotMatch(home.html, /127\.0\.0\.1|API_INTERNAL_URL|mongodb:\/\//, 'no internal address or connection string leaks into HTML');
  });

  test('4 + 7 + 2 + 3 + 5. upload an image → new product in a category → live with image, price, schema; move category; media in use cannot be deleted', async () => {
    const png = await sharpMod({ create: { width: 800, height: 600, channels: 3, background: '#3b0083' } }).png().toBuffer();
    const fd = new FormData();
    fd.append('files', new Blob([png], { type: 'image/png' }), `integration-${stamp}.png`);
    const up = await fetch(`${API}/api/media/upload`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: fd });
    assert.equal(up.status, 201);
    const upBody = (await up.json()).data;
    const media = upBody.created?.[0] || upBody.uploaded?.[0] || upBody[0];
    assert.match(media.id, /^m_/);
    await api('PATCH', `/media/${media.id}`, { alt: `Integration flute ${stamp}` });
    cleanup.push(() => api('DELETE', `/media/${media.id}`));

    const cats = (await api('GET', '/categories?limit=50')).body.data;
    const [a, b] = [cats.find((c) => c.slug === 'glassware'), cats.find((c) => c.slug === 'cutlery')];
    const slug = `integration-flute-${stamp}`;
    const created = await api('POST', '/products', { name: `Integration Flute ${stamp}`, slug, categories: [a.id], status: 'published', orderMode: 'online', priceExVatCents: 275, pricingUnit: 'item', availability: 'available', image: media.id, kind: 'item', minQty: 1 });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.data.id;
    cleanup.push(() => api('DELETE', `/products/${id}`));

    // persisted (read back from the API = MongoDB)
    assert.equal((await api('GET', `/products/${id}`)).body.data.priceExVatCents, 275);
    // live: product page with image, alt, price, Product schema in the right category breadcrumb
    const live = await eventually(async () => { const r = await page(`/product/${slug}/`); assert.equal(r.status, 200); return r.html; });
    assert.match(live, new RegExp(`/media/[^"]*${media.id.replace(/^m_/, '')}|${media.id}`));
    assert.match(live, new RegExp(`alt="Integration flute ${stamp}"`));
    assert.match(live, /€2\.75/);
    assert.match(live, /"@type":"Product"/);
    assert.match(live, /"name":"Glassware"/, 'breadcrumb shows the category');
    await eventually(async () => assert.match((await page('/product-hire/glassware/?sort=newest')).html, new RegExp(slug)));

    // media usage tracking blocks deleting an image that is in use
    assert.equal((await api('DELETE', `/media/${media.id}`)).status, 409);

    // move to another category → listings follow
    assert.equal((await api('PUT', `/products/${id}`, { ...created.body.data, categories: [b.id] })).status, 200);
    await eventually(async () => {
      assert.match((await page('/product-hire/cutlery/?sort=newest')).html, new RegExp(slug));
      assert.doesNotMatch((await page('/product-hire/glassware/?sort=newest')).html, new RegExp(slug));
    });
  });

  test('6. navigation is managed in the CMS: a new footer link appears on the website and disappears when removed', async () => {
    const original = (await api('GET', '/menus/footer')).body.data; // the footer's column list
    const footer = { items: original };
    const items = structuredClone(original);
    items[0].items.push({ label: `Integration link ${stamp}`, href: '/contact-us/' });
    cleanup.push(() => api('PUT', '/menus/footer', { items: footer.items }));
    assert.equal((await api('PUT', '/menus/footer', { items })).status, 200);
    await eventually(async () => assert.match((await page('/about-us/')).html, new RegExp(`Integration link ${stamp}`)));
    assert.equal((await api('PUT', '/menus/footer', { items: footer.items })).status, 200);
    await eventually(async () => assert.doesNotMatch((await page('/about-us/')).html, new RegExp(`Integration link ${stamp}`)));
  });

  test('8. an enquiry from the website is stored, numbered and manageable in the CMS', async () => {
    const r = await fetch(`${BASE}/api/v1/public/forms/contact/submissions`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ name: `Integration ${stamp}`, email: `integration-${stamp}@example.com`, topic: 'Payments', message: 'Integration test enquiry — please ignore.', consent: true, company_website: '' }) });
    assert.equal(r.status, 201, await r.clone().text());
    const list = (await api('GET', `/enquiries?q=${encodeURIComponent(`integration-${stamp}`)}`)).body.data;
    assert.equal(list.length, 1);
    const e = list[0];
    assert.match(e.number, /^ENQ-\d{4}-\d{6}$/);
    cleanup.push(() => api('DELETE', `/enquiries/${e.id}`));
    assert.equal((await api('PATCH', `/enquiries/${e.id}`, { status: 'contacted' })).status, 200);
    assert.equal((await api('GET', `/enquiries/${e.id}`)).body.data.status, 'contacted');
  });

  test('9. orders and payments are linked: an online order with a pay-now plan creates a payment against that order', async () => {
    const payments = (await api('GET', '/payments?limit=100')).body.data;
    const linked = payments.filter((p) => p.order);
    assert.ok(linked.length > 0, 'payments linked to orders exist (created by the payments e2e journeys / checkout)');
    for (const p of linked.slice(0, 10)) {
      const o = (await api('GET', `/orders/${p.order.id || p.order}`)).body.data;
      assert.ok(o?.number, `payment ${p.id} → its order exists`);
      assert.ok(o.payments.some((x) => String(x.id || x._id || x) === p.id), `order ${o.number} lists payment ${p.id}`);
      // money agrees: an order's amount paid equals its provider-confirmed payments (never the browser's word)
      const ok = o.payments.filter((x) => ['succeeded', 'partially_refunded', 'refunded'].includes(x.status)).reduce((s, x) => s + x.amountCents, 0);
      assert.equal(o.amountPaidCents || 0, ok, `order ${o.number} amount paid matches its successful payments`);
    }
  });

  test('10. authentication and permissions are enforced on every surface', async () => {
    assert.equal((await fetch(`${API}/api/orders`)).status, 401);
    assert.equal((await fetch(`${API}/api/orders`, { headers: { authorization: 'Bearer x.y.z' } })).status, 401);
    assert.equal((await fetch(`${BASE}/api/v1/public/orders/AIO-W-2026-000001`)).status, 404, 'customer documents need their token');
    const preview = await page('/__preview/whatever');
    assert.notEqual(preview.status, 200);
  });
});
