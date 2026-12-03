// Payments & ordering against the SANDBOX gateway: server-side session creation, hosted card page, 3-D Secure,
// signed webhooks (verification, replay, tampering), server-side verification on return, amount checks, refunds
// (idempotent, partial/full, manual), reconciliation/expiry, payment links, ordering rules, charges and admin views.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { A, P, client } from './helpers.js';
import { signWebhook } from '../../src/server/services/payments/sandbox.js';

let app, M, as;
before(async () => {
  ({ app, M } = await startStack());
  const c = client(app);
  await c.setup(['administrator', 'content_manager']);
  ({ as } = c);
  const pay = (await as('super').get('/settings/payments').expect(200)).body.data;
  await as('super').put('/settings/payments', { ...pay, mode: 'provider' }).expect(200);
});
after(stopStack);

const eventually = async (fn, ms = 3000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { return await fn(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 50)); } } throw last; };
const qs = (loc) => Object.fromEntries(new URL(loc, 'http://x').searchParams);
/** Customer pays on the sandbox hosted page; returns the payment id + view token from the redirect back to our site. */
async function payAtGateway(redirectUrl, number = '4242424242424242', extra = {}) {
  await request(app).get(redirectUrl).expect(200);
  const r = await request(app).post(redirectUrl).type('form').send({ number, expiry: '12/30', cvc: '123', ...extra }).expect(303);
  return { location: r.headers.location, ...qs(r.headers.location) };
}
const form = { reference: 'AIO12345', amount: '250.00', name: 'Pat Murphy', email: 'pat@example.com', phone: '053 918 4535', address: '1 Main St', town: 'Wexford', county: 'Wexford', eircode: 'Y35 F4C2' };
const startRef = (key, body = form) => request(app).post(P('/payments/reference')).set('Idempotency-Key', key).send(body);
const webhook = (body, sig = signWebhook(body)) => request(app).post('/api/v1/webhooks/payments/sandbox').set('content-type', 'application/json').set('sandbox-signature', sig).send(body);

describe('Pay Online configuration', () => {
  test('legacy mode keeps the existing payment page; provider mode uses the integration', async () => {
    const pay = (await as('super').get('/settings/payments').expect(200)).body.data;
    await as('super').put('/settings/payments', { ...pay, mode: 'legacy' }).expect(200);
    const legacy = (await request(app).get(P('/payments/config')).expect(200)).body.data;
    assert.equal(legacy.mode, 'legacy');
    assert.match(legacy.legacyUrl, /^https:\/\//);
    await startRef('legacy-key-0001').expect(503); // integrated flow refused while legacy is active
    await as('super').put('/settings/payments', { ...pay, mode: 'provider' }).expect(200);
    const cfg = (await request(app).get(P('/payments/config')).expect(200)).body.data;
    assert.deepEqual([cfg.mode, cfg.provider.name, cfg.provider.sandbox], ['provider', 'sandbox', true]);
  });
});

describe('pay against an AIO reference', () => {
  test('validation of amount and reference', async () => {
    const r = await startRef('val-key-0001', { ...form, reference: 'XYZ', amount: '5' }).expect(422);
    const paths = r.body.error.details.map((d) => d.path);
    assert.ok(paths.includes('reference') && paths.includes('amount'));
  });

  test('server creates the session; idempotency key reuses it; no card data is ever stored', async () => {
    const a = await startRef('ref-key-0001').expect(201);
    const b = await startRef('ref-key-0001').expect(201);
    assert.equal(a.body.data.paymentId, b.body.data.paymentId);
    assert.match(a.body.data.redirectUrl, /^\/api\/v1\/sandbox-gateway\/pay\/sbx_sess_/);
    const p0 = await M.Payment.findById(a.body.data.paymentId).lean();
    assert.equal(p0.status, 'pending');
    assert.equal(p0.amountCents, 25000);
    const page = await request(app).get(a.body.data.redirectUrl).expect(200);
    assert.match(page.text, /€250\.00/);

    const back = await payAtGateway(a.body.data.redirectUrl);
    assert.equal(back.p, a.body.data.paymentId);
    const p = await M.Payment.findById(back.p).lean();
    assert.equal(p.status, 'succeeded', 'settled by the signed webhook');
    assert.equal(p.method.last4, '4242');
    assert.equal(p.method.brand, 'visa');
    assert.ok(p.paidAt);
    const everything = JSON.stringify([await M.Payment.find().lean(), await M.SandboxSession.find().lean(), await M.WebhookEvent.find().lean(), await M.AuditLog.find().lean()]);
    assert.ok(!everything.includes('4242424242424242'), 'full card number never persisted');
    assert.ok(!/"cvc"\s*:\s*"123"/.test(everything), 'CVC never persisted');
    assert.ok(await M.Outbox.exists({ template: 'payment-receipt', to: 'pat@example.com' }));
    const st = (await request(app).get(P(`/payments/${back.p}/status`)).query({ t: back.t }).expect(200)).body.data;
    assert.equal(st.status, 'succeeded');
    assert.equal(st.card, 'visa •••• 4242');
    await request(app).get(P(`/payments/${back.p}/status`)).query({ t: 'wrong-token' }).expect(404);
  });

  test('declined and insufficient-funds cards fail with a reason; the office is told', async () => {
    for (const [card, reason] of [['4000000000000002', 'Card declined'], ['4000000000009995', 'Insufficient funds']]) {
      const s = await startRef(`decline-${card.slice(-4)}-0001`).expect(201);
      const back = await payAtGateway(s.body.data.redirectUrl, card);
      const st = (await request(app).get(P(`/payments/${back.p}/status`)).query({ t: back.t }).expect(200)).body.data;
      assert.equal(st.status, 'failed');
      assert.equal(st.failureReason, reason);
    }
    assert.ok(await M.Outbox.exists({ template: 'payment-failed' }));
  });

  test('3-D Secure challenge: approve → paid, fail → failed', async () => {
    for (const [result, expected] of [['approve', 'succeeded'], ['fail', 'failed']]) {
      const s = await startRef(`3ds-${result}-key-0001`).expect(201);
      const r = await request(app).post(s.body.data.redirectUrl).type('form').send({ number: '4000002760003184', expiry: '12/30', cvc: '123' }).expect(303);
      assert.match(r.headers.location, /\/3ds$/);
      const done = await request(app).post(r.headers.location).type('form').send({ result }).expect(303);
      const { p, t } = qs(done.headers.location);
      assert.equal((await request(app).get(P(`/payments/${p}/status`)).query({ t }).expect(200)).body.data.status, expected);
    }
  });

  test('cancel on the hosted page → cancelled', async () => {
    const s = await startRef('cancel-key-00001').expect(201);
    const r = await request(app).post(`${s.body.data.redirectUrl}/cancel`).expect(303);
    assert.match(r.headers.location, /cancelled=1/);
    const { p, t } = qs(r.headers.location);
    assert.equal((await request(app).get(P(`/payments/${p}/status`)).query({ t }).expect(200)).body.data.status, 'cancelled');
  });

  test('lost webhook: the return page verifies with the provider server-side', async () => {
    const s = await startRef('lost-webhook-0001').expect(201);
    const back = await payAtGateway(s.body.data.redirectUrl, '4242424242424242', { suppressWebhook: '1' });
    assert.equal((await M.Payment.findById(back.p).lean()).status, 'pending', 'no webhook arrived');
    const st = (await request(app).get(P(`/payments/${back.p}/status`)).query({ t: back.t }).expect(200)).body.data;
    assert.equal(st.status, 'succeeded');
    const p = await M.Payment.findById(back.p).lean();
    assert.ok(p.verifiedAt);
    assert.ok(p.events.some((e) => e.source === 'verify' && e.status === 'succeeded'));
  });

  test('the browser cannot mark a payment paid (return URL parameters are ignored)', async () => {
    const s = await startRef('fake-success-0001').expect(201);
    const p = await M.Payment.findById(s.body.data.paymentId).lean();
    await request(app).get(P(`/payments/${p._id}/status`)).query({ t: p.viewToken, status: 'succeeded', paid: 'true' }).expect(200);
    assert.equal((await M.Payment.findById(p._id).lean()).status, 'pending');
  });
});

describe('webhook security', () => {
  let p;
  before(async () => {
    const s = await startRef('webhook-sec-0001').expect(201);
    p = await M.Payment.findById(s.body.data.paymentId).lean();
  });
  const evt = (over = {}) => JSON.stringify({ id: `evt_test_${Math.random().toString(36).slice(2)}`, type: 'payment.succeeded', created: Math.floor(Date.now() / 1000), data: { session: p.providerRef, status: 'succeeded', amount: p.amountCents, currency: 'EUR', ...over } });

  test('missing, invalid and stale signatures are rejected and security-logged', async () => {
    const body = evt();
    await request(app).post('/api/v1/webhooks/payments/sandbox').set('content-type', 'application/json').send(body).expect(401);
    await webhook(body, `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`).expect(401);
    await webhook(body, signWebhook(body, Math.floor(Date.now() / 1000) - 3600)).expect(401);
    await webhook(body, signWebhook(body, undefined, 'not-the-secret')).expect(401);
    assert.equal((await M.Payment.findById(p._id).lean()).status, 'pending');
    assert.ok(await M.AuditLog.exists({ action: 'payments.webhook_rejected', level: 'alert' }));
  });
  test('a correctly signed "succeeded" event is not trusted on its own — the provider still says pending', async () => {
    await webhook(evt()).expect(200);
    assert.equal((await M.Payment.findById(p._id).lean()).status, 'pending');
  });
  test('replayed events are processed once', async () => {
    const body = evt();
    await webhook(body).expect(200);
    const dup = await webhook(body).expect(200);
    assert.equal(dup.body.data.duplicate, true);
    assert.equal(await M.WebhookEvent.countDocuments({ eventId: JSON.parse(body).id }), 1);
  });
  test('amount mismatch is flagged and never marked paid', async () => {
    const s = await startRef('mismatch-key-0001').expect(201);
    const pay = await M.Payment.findById(s.body.data.paymentId).lean();
    await M.SandboxSession.updateOne({ _id: pay.providerRef }, { $set: { amountCents: 100 } }); // provider charged a different amount
    await payAtGateway(s.body.data.redirectUrl);
    const after = await M.Payment.findById(pay._id).lean();
    assert.equal(after.status, 'pending');
    assert.ok(after.flags.includes('amount_mismatch'));
  });
  test('unknown providers are 404', async () => {
    await request(app).post('/api/v1/webhooks/payments/stripe').set('content-type', 'application/json').send('{}').expect(404);
  });
});

describe('refunds', () => {
  let id;
  before(async () => {
    const s = await startRef('refund-src-0001', { ...form, amount: '100.00' }).expect(201);
    id = (await payAtGateway(s.body.data.redirectUrl)).p;
  });
  test('needs payments.publish', async () => {
    await as('content_manager').post(`/payments/${id}/refunds`, { amountCents: 1000, reason: 'test' }).expect(403);
  });
  test('partial refund is idempotent and settled by webhook', async () => {
    const r1 = await as('administrator').post(`/payments/${id}/refunds`, { amountCents: 2500, reason: 'Two chairs returned unused' }).set('Idempotency-Key', 'refund-key-0001').expect(201);
    assert.equal(r1.body.data.refunds.length, 1);
    const r2 = await as('administrator').post(`/payments/${id}/refunds`, { amountCents: 2500, reason: 'Two chairs returned unused' }).set('Idempotency-Key', 'refund-key-0001').expect(200);
    assert.equal(r2.body.data.refunds.length, 1, 'same key → no second refund');
    await eventually(async () => { const p = await M.Payment.findById(id).lean(); assert.equal(p.status, 'partially_refunded'); assert.equal(p.refundedCents, 2500); assert.equal(p.refunds[0].status, 'succeeded'); });
    assert.ok(await M.AuditLog.exists({ action: 'payments.refunded', category: 'security' }));
  });
  test('cannot refund more than remains; full remainder → refunded', async () => {
    await as('administrator').post(`/payments/${id}/refunds`, { amountCents: 9000, reason: 'too much' }).set('Idempotency-Key', 'refund-key-0002').expect(422);
    await as('administrator').post(`/payments/${id}/refunds`, { amountCents: 7500, reason: 'Event cancelled' }).set('Idempotency-Key', 'refund-key-0003').expect(201);
    await eventually(async () => assert.equal((await M.Payment.findById(id).lean()).status, 'refunded'));
    await as('administrator').post(`/payments/${id}/refunds`, { amountCents: 100, reason: 'again' }).set('Idempotency-Key', 'refund-key-0004').expect(409);
    assert.ok(await M.Outbox.exists({ template: 'payment-refunded' }));
  });
  test('manual refund records (made in the provider dashboard)', async () => {
    const s = await startRef('manual-ref-0001', { ...form, amount: '40.00' }).expect(201);
    const pid = (await payAtGateway(s.body.data.redirectUrl)).p;
    const r = await as('administrator').post(`/payments/${pid}/manual-refunds`, { amountCents: 4000, reason: 'Refunded by bank transfer', reference: 'BT-2201' }).expect(201);
    assert.equal(r.body.data.status, 'refunded');
    assert.equal(r.body.data.refunds[0].manual, true);
  });
});

describe('reconciliation and expiry', () => {
  test('abandoned sessions expire; reconcile updates stale payments', async () => {
    const s = await startRef('expire-key-00001').expect(201);
    const p = await M.Payment.findById(s.body.data.paymentId).lean();
    await M.SandboxSession.updateOne({ _id: p.providerRef }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const r = (await as('administrator').post('/payments/reconcile').expect(200)).body.data;
    assert.ok(r.checked >= 1);
    assert.equal((await M.Payment.findById(p._id).lean()).status, 'expired');
  });
  test('admin verify re-checks one payment with the provider', async () => {
    const s = await startRef('verify-key-00001').expect(201);
    await payAtGateway(s.body.data.redirectUrl, '4242424242424242', { suppressWebhook: '1' });
    const r = (await as('administrator').post(`/payments/${s.body.data.paymentId}/verify`).expect(200)).body.data;
    assert.equal(r.status, 'succeeded');
  });
});

describe('payment links', () => {
  test('staff link → customer pays the fixed amount → link marked paid; reuse refused', async () => {
    const r = (await as('administrator').post('/payment-requests', { amountCents: 75000, reference: 'AIO77001', email: 'bride@example.com', name: 'Aoife Byrne', description: 'Wedding marquee deposit', kind: 'deposit' }).expect(201)).body.data;
    const token = r.url.split('/pay/')[1].replace(/\/$/, '');
    assert.ok(!JSON.stringify(await M.PaymentRequest.find().select('+tokenHash').lean()).includes(token), 'token stored hashed only');
    assert.ok(await M.Outbox.exists({ template: 'payment-request', to: 'bride@example.com' }));
    const view = (await request(app).get(P(`/payment-requests/${token}`)).expect(200)).body.data;
    assert.deepEqual([view.amountCents, view.reference, view.status], [75000, 'AIO77001', 'open']);
    const start = (await request(app).post(P(`/payment-requests/${token}/pay`)).send({ amountCents: 1 }).expect(201)).body.data;
    const pay = await M.Payment.findById(start.paymentId).lean();
    assert.equal(pay.amountCents, 75000, 'customer cannot change the amount');
    await payAtGateway(start.redirectUrl);
    assert.equal((await request(app).get(P(`/payment-requests/${token}`)).expect(200)).body.data.status, 'paid');
    await request(app).post(P(`/payment-requests/${token}/pay`)).expect(409);
  });
  test('resend disables the old link; expired and cancelled links cannot be paid', async () => {
    const r = (await as('administrator').post('/payment-requests', { amountCents: 5000, reference: 'AIO77002', email: 'x@example.com', send: false }).expect(201)).body.data;
    const oldToken = r.url.split('/pay/')[1].replace(/\/$/, '');
    const re = (await as('administrator').post(`/payment-requests/${r.request.id}/resend`).expect(200)).body.data;
    const newToken = re.url.split('/pay/')[1].replace(/\/$/, '');
    await request(app).get(P(`/payment-requests/${oldToken}`)).expect(404);
    await M.PaymentRequest.updateOne({ _id: r.request.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await request(app).post(P(`/payment-requests/${newToken}/pay`)).expect(409);
    const c = (await as('administrator').post('/payment-requests', { amountCents: 5000, reference: 'AIO77003', email: 'y@example.com', send: false }).expect(201)).body.data;
    await as('administrator').post(`/payment-requests/${c.request.id}/cancel`).expect(200);
    await request(app).post(P(`/payment-requests/${c.url.split('/pay/')[1].replace(/\/$/, '')}/pay`)).expect(409);
    await request(app).get(P('/payment-requests/short')).expect(404);
  });
});

describe('ordering', () => {
  const details = { firstName: 'Cara', lastName: 'Doyle', email: 'cara@example.com', phone: '087 111 2222', address1: '2 Main St', town: 'Wexford', county: 'Wexford', eircode: 'Y35 F4C2', terms: true };
  const inDays = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const setCommerce = async (patch) => { const c = (await as('super').get('/settings/commerce').expect(200)).body.data; await as('super').put('/settings/commerce', { ...c, ...patch }).expect(200); };

  test('quantity rules and unavailable products', async () => {
    const agent = request.agent(app);
    const p = await M.Product.findOne({ orderMode: 'online', priceExVatCents: { $gt: 0 } }).lean();
    await M.Product.updateOne({ _id: p._id }, { $set: { minQty: 10, maxQty: 50 } });
    await agent.post(P('/basket/items')).send({ productId: p._id, qty: 2 }).expect(422);
    await agent.post(P('/basket/items')).send({ productId: p._id, qty: 60 }).expect(422);
    const ok = await agent.post(P('/basket/items')).send({ productId: p._id, qty: 10 }).expect(201);
    await agent.patch(P(`/basket/items/${ok.body.data.items[0].id}`)).send({ qty: 3 }).expect(422);
    await M.Product.updateOne({ _id: p._id }, { $set: { availability: 'unavailable', minQty: 1 }, $unset: { maxQty: 1 } });
    await agent.post(P('/basket/items')).send({ productId: p._id, qty: 1 }).expect(409);
    const view = (await agent.get(P('/basket')).expect(200)).body.data;
    assert.equal(view.items.length, 0);
    assert.match(view.notices[0], /no longer available/);
    await M.Product.updateOne({ _id: p._id }, { $set: { availability: 'available' } });
  });

  test('hire dates: notice, return after start, per-day pricing, maximum online length', async () => {
    const agent = request.agent(app);
    const p = await M.Product.findOne({ orderMode: 'online', priceExVatCents: { $gt: 0 }, slug: { $ne: 'home-party-packages-20-people' } }).lean();
    await M.Product.updateOne({ _id: p._id }, { $set: { pricingUnit: 'day' } });
    await agent.post(P('/basket/items')).send({ productId: p._id, qty: 2 }).expect(201);
    await agent.put(P('/basket/hire')).send({ hireStart: inDays(0), fulfilment: 'collection' }).expect(422);
    await agent.put(P('/basket/hire')).send({ hireStart: inDays(10), hireEnd: inDays(9), fulfilment: 'collection' }).expect(422);
    await agent.put(P('/basket/hire')).send({ hireStart: inDays(10), hireEnd: inDays(40), fulfilment: 'collection' }).expect(422);
    const v = (await agent.put(P('/basket/hire')).send({ hireStart: inDays(10), hireEnd: inDays(13), fulfilment: 'collection' }).expect(200)).body.data;
    assert.equal(v.hireDays, 3);
    assert.equal(v.charges.itemsExVatCents, 2 * p.priceExVatCents * 3, 'per-day items × qty × days');
    assert.equal(v.charges.vatCents, Math.round(v.charges.subtotalExVatCents * 0.23));
    await M.Product.updateOne({ _id: p._id }, { $set: { pricingUnit: 'item' } });
  });

  test('request-to-book (default): delivery to be priced creates an enquiry; checkout is idempotent; no payment taken', async () => {
    const agent = request.agent(app);
    const pkg = await M.Product.findOne({ slug: 'home-party-packages-20-people' }).lean();
    const quoteOnly = await M.Product.findOne({ orderMode: 'quote' }).lean();
    await agent.post(P('/basket/items')).send({ productId: pkg._id, qty: 1 }).expect(201);
    await agent.post(P('/basket/items')).send({ productId: quoteOnly._id, qty: 2 }).expect(201);
    const v = (await agent.put(P('/basket/hire')).send({ hireStart: inDays(12), fulfilment: 'delivery', county: 'Cork' }).expect(200)).body.data;
    assert.equal(v.charges.delivery.status, 'tbc');
    assert.equal(v.charges.payment.mode, 'request');
    await agent.post(P('/checkout')).send({ ...details, deliverySameAsBilling: false }).expect(422); // delivery address required
    const body = { ...details, deliverySameAsBilling: false, deliveryAddress1: 'The Field', deliveryTown: 'Kinsale', deliveryCounty: 'Cork', siteNotes: 'Grass, gate 3m wide' };
    const r = await agent.post(P('/checkout')).set('Idempotency-Key', 'checkout-key-0001').send(body).expect(201);
    assert.equal(r.body.data.next, 'confirmation');
    const again = await request(app).post(P('/checkout')).set('Idempotency-Key', 'checkout-key-0001').send(body).expect(201);
    assert.equal(again.body.data.orderNumber, r.body.data.orderNumber, 'retry with the same key returns the same order');
    const o = await M.Order.findOne({ number: r.body.data.orderNumber }).lean();
    assert.equal(o.quoteItems.length, 1);
    assert.equal(o.priceToBeConfirmed, true);
    assert.equal(o.delivery.town, 'Kinsale');
    assert.equal(o.paymentStatus, 'unpaid');
    const enq = await M.Enquiry.findById(o.enquiry).lean();
    assert.equal(enq.source, 'order');
    assert.match(enq.additionalRequirements, /Price on request/);
    assert.equal(await M.Payment.countDocuments({ order: String(o._id) }), 0);

    // office prices the order, then emails a payment link for the balance; customer pays → order paid
    const oid = String(o._id);
    await as('administrator').post(`/orders/${oid}/payment-request`, { kind: 'balance' }).expect(409); // price not confirmed yet
    const priced = (await as('administrator').put(`/orders/${oid}/pricing`, { deliveryFeeExVatCents: 9000, quoteItems: [{ id: o.quoteItems[0].id, unitPriceExVatCents: 2500 }] }).expect(200)).body.data;
    assert.equal(priced.priceToBeConfirmed, false);
    assert.equal(priced.charges.subtotalExVatCents, pkg.priceExVatCents + 2 * 2500 + 9000);
    const link = (await as('administrator').post(`/orders/${oid}/payment-request`, { kind: 'balance' }).expect(201)).body.data;
    assert.equal(link.request.amountCents, priced.charges.totalCents);
    const token = link.url.split('/pay/')[1].replace(/\/$/, '');
    const start = (await request(app).post(P(`/payment-requests/${token}/pay`)).expect(201)).body.data;
    await payAtGateway(start.redirectUrl);
    const paid = (await as('administrator').get(`/orders/${oid}`).expect(200)).body.data;
    assert.equal(paid.paymentStatus, 'paid');
    assert.equal(paid.balanceCents, 0);
  });

  test('pay-now mode: fully priced orders go to the hosted page; failure can be retried; order confirmed only after payment', async () => {
    await setCommerce({ onlinePaymentMode: 'full' });
    const agent = request.agent(app);
    const pkg = await M.Product.findOne({ slug: 'home-party-packages-20-people' }).lean();
    await agent.post(P('/basket/items')).send({ productId: pkg._id, qty: 2 }).expect(201);
    await agent.put(P('/basket/hire')).send({ hireStart: inDays(14), fulfilment: 'collection' }).expect(200);
    const r = (await agent.post(P('/checkout')).send(details).expect(201)).body.data;
    assert.equal(r.next, 'payment');
    const o = await M.Order.findOne({ number: r.orderNumber }).lean();
    assert.equal(o.status, 'pending_payment');
    assert.equal(r.amountCents, o.charges.totalCents);
    const failed = await payAtGateway(r.redirectUrl, '4000000000000002');
    const st = (await request(app).get(P(`/payments/${failed.p}/status`)).query({ t: failed.t }).expect(200)).body.data;
    assert.equal(st.status, 'failed');
    assert.equal((await M.Order.findById(o._id).lean()).paymentStatus, 'failed');
    const retry = (await request(app).post(P(`/orders/${r.orderNumber}/pay`)).query({ t: r.viewToken }).expect(201)).body.data;
    await payAtGateway(retry.redirectUrl);
    const after = await M.Order.findById(o._id).lean();
    assert.equal(after.paymentStatus, 'paid');
    assert.equal(after.status, 'pending_confirmation', 'paid orders join the confirmation queue');
    await request(app).post(P(`/orders/${r.orderNumber}/pay`)).query({ t: r.viewToken }).expect(409);
  });

  test('deposit mode charges the deposit; anything to be priced falls back to request-to-book', async () => {
    await setCommerce({ onlinePaymentMode: 'deposit', depositPct: 25 });
    const agent = request.agent(app);
    const pkg = await M.Product.findOne({ slug: 'home-party-packages-20-people' }).lean();
    await agent.post(P('/basket/items')).send({ productId: pkg._id, qty: 4 }).expect(201);
    await agent.put(P('/basket/hire')).send({ hireStart: inDays(15), fulfilment: 'collection' }).expect(200);
    const r = (await agent.post(P('/checkout')).send(details).expect(201)).body.data;
    const o = await M.Order.findOne({ number: r.orderNumber }).lean();
    assert.equal(r.amountCents, Math.round(o.charges.totalCents * 0.25));
    await payAtGateway(r.redirectUrl);
    assert.equal((await M.Order.findById(o._id).lean()).paymentStatus, 'deposit_paid');

    const agent2 = request.agent(app);
    await agent2.post(P('/basket/items')).send({ productId: pkg._id, qty: 1 }).expect(201);
    await agent2.put(P('/basket/hire')).send({ hireStart: inDays(15), fulfilment: 'delivery', county: 'Wexford' }).expect(200);
    const r2 = (await agent2.post(P('/checkout')).send(details).expect(201)).body.data;
    assert.equal(r2.next, 'confirmation', 'delivery price unknown → no payment at checkout');

    await setCommerce({ deliveryPricing: 'zones', deliveryZones: [{ name: 'Wexford & Wicklow', counties: ['Wexford', 'Wicklow'], feeExVatCents: 4000 }] });
    const agent3 = request.agent(app);
    await agent3.post(P('/basket/items')).send({ productId: pkg._id, qty: 1 }).expect(201);
    const v3 = (await agent3.put(P('/basket/hire')).send({ hireStart: inDays(15), fulfilment: 'delivery', county: 'Wexford' }).expect(200)).body.data;
    assert.equal(v3.charges.delivery.status, 'priced');
    assert.equal(v3.charges.delivery.feeExVatCents, 4000);
    assert.equal(v3.charges.payment.mode, 'deposit');
    await setCommerce({ onlinePaymentMode: 'request', deliveryPricing: 'quote', deliveryZones: [] });
  });
});

describe('admin payment dashboard', () => {
  test('summary, filters, detail and export', async () => {
    const s = (await as('administrator').get('/payments/summary').expect(200)).body.data;
    assert.ok(s.today.count >= 3);
    assert.ok(s.failed30.count >= 2);
    assert.ok(s.byStatus.refunded);
    assert.equal(s.provider.name, 'sandbox');
    const paid = (await as('administrator').get('/payments?status=paid&limit=100').expect(200)).body;
    assert.ok(paid.data.every((p) => ['succeeded', 'partially_refunded', 'refunded'].includes(p.status)));
    assert.ok(paid.data.every((p) => !('events' in p)));
    const refunded = (await as('administrator').get('/payments?refund=full').expect(200)).body.data;
    assert.ok(refunded.length >= 1 && refunded.every((p) => p.status === 'refunded'));
    const flagged = (await as('administrator').get('/payments?flagged=true').expect(200)).body.data;
    assert.ok(flagged.some((p) => p.flags.includes('amount_mismatch')));
    const one = (await as('administrator').get(`/payments/${refunded[0].id}`).expect(200)).body.data;
    assert.ok(one.webhooks.length >= 1 && one.events.length >= 2);
    assert.equal(one.refundableCents, 0);
    const csv = await as('administrator').get('/payments/export.csv?status=paid').expect(200);
    assert.match(csv.text, /Provider reference/);
    await as('content_manager').get('/payments').expect(403);
  });
});

describe('catalogue', () => {
  test('filters, facets, sorting and search', async () => {
    const r = (await request(app).get(P('/products')).query({ facets: 'true', limit: 100 }).expect(200)).body;
    assert.ok(r.facets.categories.length > 3);
    assert.ok(r.facets.mode.some((m) => m.value === 'quote'));
    const quote = (await request(app).get(P('/products')).query({ mode: 'quote', limit: 100 }).expect(200)).body.data;
    assert.ok(quote.length >= 1 && quote.every((p) => p.mode === 'quote'));
    const priced = (await request(app).get(P('/products')).query({ mode: 'order', sort: 'price-desc', minPrice: 1, maxPrice: 50, limit: 100 }).expect(200)).body.data;
    assert.ok(priced.every((p, i) => p.priceExVatCents >= 100 && p.priceExVatCents <= 5000 && (i === 0 || priced[i - 1].priceExVatCents >= p.priceExVatCents)));
    await request(app).get(P('/products')).query({ sort: 'evil' }).expect(422);
    const s = (await request(app).get(P('/products')).query({ q: 'glass' }).expect(200)).body.data;
    assert.ok(s.length > 0);
  });
  test('product detail: gallery, specifications, pricing unit, availability, related', async () => {
    const p = (await request(app).get(P('/products/home-party-packages-20-people')).expect(200)).body.data;
    assert.ok(p.images.length >= 1);
    assert.ok(Array.isArray(p.specifications));
    assert.equal(p.pricingUnitLabel, 'per set');
    assert.equal(p.mode, 'order');
    assert.ok(p.related.length > 0 && p.related.every((x) => x.slug !== p.slug));
  });
  test('CMS: product fields are validated (online products need a price)', async () => {
    const cat = (await as('super').get('/categories?limit=1').expect(200)).body.data[0];
    const bad = await as('super').post('/products', { name: 'Test marquee', slug: 'test-marquee-p5', categories: [cat.id], status: 'published', orderMode: 'online', priceExVatCents: 0 }).expect(422);
    assert.ok(bad.body.error.details.some((d) => d.path === 'priceExVatCents'));
    const ok = await as('super').post('/products', { name: 'Test marquee', slug: 'test-marquee-p5', sku: 'MQ-P5', categories: [cat.id], status: 'published', orderMode: 'quote', availability: 'on_request', pricingUnit: 'sqm', specifications: [{ label: 'Width', value: '12 m' }] }).expect(201);
    const pub = (await request(app).get(P('/products/test-marquee-p5')).expect(200)).body.data;
    assert.deepEqual([pub.mode, pub.specifications[0].value, pub.availability], ['quote', '12 m', 'on_request']);
    await as('super').del(`/products/${ok.body.data.id}`).expect(204);
  });
});
