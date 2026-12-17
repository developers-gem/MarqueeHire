// @ts-check
/**
 * Payment service (provider-agnostic). Rules:
 *  - Sessions are created server-side with amounts computed on the server; the browser only ever gets a redirect URL.
 *  - The provider is the source of truth: webhooks (signature-verified, deduplicated) and server-to-server
 *    `retrieve` calls change status — the return URL and anything the browser says never do.
 *  - Success is only recorded when the provider's amount and currency match ours (else flagged for review).
 *  - Idempotency: session creation, checkout and refunds accept an Idempotency-Key; webhook events are stored once.
 *  - No card data is ever received or stored — only provider references and the brand/last-4 the provider reports.
 */
import crypto from 'node:crypto';
import { Payment, PaymentRequest, Order, WebhookEvent, Customer } from '../../models/index.js';
import { getSetting } from '../settings.js';
import { config, parseEmailList } from '../../config.js';
import { AppError, notFound, unprocessable, zodDetails } from '../../lib/errors.js';
import { formatEUR, payOnlineSchema as sharedPayOnlineSchema } from '#shared/commerce';
import { getProvider } from './provider.js';
import { sendEmail } from '../email.js';
import { logger } from '../../lib/logger.js';
import { upsertFromContact } from '../customers.js';

const site = () => config.SITE_URL.replace(/\/$/, '');
const notifyTo = async () => {
  const override = parseEmailList(config.ORDER_NOTIFY_EMAIL);
  return override.length ? override : ((await getSetting('payments')).notifyEmail || (await getSetting('site')).email || 'info@allinoneeventhire.ie');
};

/** Allowed status transitions (provider-reported). Late success after a failure/expiry is accepted — the provider is authoritative. */
const TRANSITIONS = {
  created: ['pending', 'succeeded', 'failed', 'cancelled', 'expired'],
  pending: ['succeeded', 'failed', 'cancelled', 'expired'],
  failed: ['succeeded'], cancelled: ['succeeded'], expired: ['succeeded'],
  succeeded: ['partially_refunded', 'refunded'],
  partially_refunded: ['partially_refunded', 'refunded'],
  refunded: [],
};
export const canTransition = (from, to) => from === to || (TRANSITIONS[from] || []).includes(to);

// ---------------------------------------------------------------- session creation
/**
 * @param {{ purpose: 'reference'|'order'|'payment_request', amountCents: number, reference: string, description: string,
 *   payer: any, order?: string, paymentRequest?: any, customer?: any, idempotencyKey?: string, returnPath: string, message?: string }} p
 */
export async function createPayment(p) {
  const provider = getProvider();
  if (provider.name === 'none') throw new AppError(503, 'payments_unavailable', 'Online card payments are not available yet. Please call us on 053 918 4535 to pay by card.');
  if (p.idempotencyKey) {
    const existing = await Payment.findOne({ idempotencyKey: p.idempotencyKey, status: { $in: ['created', 'pending'] } }).lean();
    if (existing?.redirectUrl) return { paymentId: String(existing._id), redirectUrl: existing.redirectUrl, viewToken: existing.viewToken };
  }
  const viewToken = crypto.randomBytes(16).toString('base64url');
  const payment = await Payment.create({
    purpose: p.purpose, reference: p.reference, description: p.description, amountCents: p.amountCents, currency: 'EUR', status: 'created', provider: provider.name,
    payer: p.payer, customer: p.customer, order: p.order, paymentRequest: p.paymentRequest, message: p.message, idempotencyKey: p.idempotencyKey || undefined, viewToken,
    events: [{ at: new Date(), source: 'api', status: 'created' }],
  });
  const pid = String(payment._id);
  const returnUrl = `${site()}${p.returnPath}${p.returnPath.includes('?') ? '&' : '?'}p=${pid}&t=${viewToken}`;
  try {
    const session = await provider.createSession({
      paymentId: pid, amountCents: p.amountCents, currency: 'EUR', reference: p.reference, description: p.description, customerEmail: p.payer?.email,
      returnUrl, cancelUrl: `${returnUrl}&cancelled=1`, idempotencyKey: `pay_${pid}`, metadata: { paymentId: pid, purpose: p.purpose },
    });
    await Payment.updateOne({ _id: payment._id }, { $set: { status: 'pending', providerRef: session.providerRef, redirectUrl: session.redirectUrl, returnUrl, sessionExpiresAt: session.expiresAt }, $push: { events: { at: new Date(), source: 'api', status: 'pending', note: 'Hosted payment session created' } } });
    return { paymentId: pid, redirectUrl: session.redirectUrl, viewToken };
  } catch (e) {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: 'failed', failedAt: new Date(), failureReason: 'Could not start the payment session' }, $push: { events: { at: new Date(), source: 'api', status: 'failed', note: String(e.message).slice(0, 200) } } });
    logger.error({ err: e, payment: pid }, 'payment session creation failed');
    if (e instanceof AppError) throw e;
    throw new AppError(502, 'provider_unavailable', 'We couldn’t reach the payment provider. Please try again in a moment.');
  }
}

/** Pay Online: pay an amount against an AIO quote/invoice reference. */
export const payOnlineSchema = async () => sharedPayOnlineSchema(await getSetting('payments'));
export async function startReferencePayment(body, idempotencyKey) {
  const s = await getSetting('payments');
  if (!s.enabled || s.mode !== 'provider') throw new AppError(503, 'payments_unavailable', 'Online payments are handled on our existing payment page for now');
  const r = (await payOnlineSchema()).safeParse(body);
  if (!r.success) throw unprocessable('Please check the highlighted fields', zodDetails(r.error));
  const d = r.data;
  const customer = await upsertFromContact({ name: d.name, email: d.email, phone: d.phone }, 'enquiry').catch(() => null);
  const reference = d.reference.replace(/\s+/g, '');
  return createPayment({
    purpose: 'reference', amountCents: Math.round(d.amount * 100), reference, description: `Payment against ${reference}`,
    payer: { name: d.name, email: d.email, phone: d.phone, address: d.address, town: d.town, county: d.county, eircode: d.eircode?.toUpperCase() },
    customer: customer?._id, idempotencyKey: idempotencyKey ? `ref:${idempotencyKey}` : undefined, message: d.message || undefined, returnPath: '/pay-online/confirmation/',
  });
}

// ---------------------------------------------------------------- applying provider state
const EVENT_EMAIL = { succeeded: true, failed: true };

/**
 * Apply a provider-reported state to a payment (from a webhook or a server-side verification).
 * @param {any} p payment (lean)
 * @param {{ status?: string, amountCents?: number, currency?: string, failureReason?: string, method?: any, refunds?: any[] }} u
 * @param {{ source: 'webhook'|'verify'|'reconcile', eventId?: string }} src
 */
export async function applyProviderState(p, u, src) {
  const set = { verifiedAt: new Date() };
  const events = [];
  const flags = new Set(p.flags || []);
  let status = p.status;

  if (u.status && u.status !== 'pending') {
    if (u.status === 'succeeded' && (u.amountCents !== p.amountCents || (u.currency && u.currency !== p.currency))) {
      flags.add('amount_mismatch');
      events.push({ at: new Date(), source: src.source, eventId: src.eventId, status: p.status, note: `Provider reported ${u.amountCents} ${u.currency} — expected ${p.amountCents} ${p.currency}; NOT marked paid` });
      logger.error({ payment: String(p._id), reported: u.amountCents, expected: p.amountCents }, 'payment amount mismatch');
    } else if (!['succeeded', 'partially_refunded', 'refunded'].includes(p.status) || u.status !== 'succeeded') {
      if (canTransition(p.status, u.status) && u.status !== p.status) {
        status = u.status;
        events.push({ at: new Date(), source: src.source, eventId: src.eventId, status, note: u.failureReason });
        if (status === 'succeeded') set.paidAt = new Date();
        if (['failed', 'cancelled', 'expired'].includes(status)) { set.failedAt = new Date(); set.failureReason = u.failureReason || status; }
      }
    }
  }
  if (u.method?.last4) set.method = { brand: u.method.brand, last4: String(u.method.last4).slice(-4), type: u.method.type || 'card' };

  // refunds reported by the provider (merge by provider refund ref)
  const refunds = (p.refunds || []).map((r) => ({ ...r }));
  for (const pr of u.refunds || []) {
    const mine = refunds.find((r) => r.refundRef === pr.refundRef);
    if (mine) { if (mine.status !== pr.status) { mine.status = pr.status; if (pr.status === 'succeeded') mine.settledAt = new Date(); } }
    else refunds.push({ refundRef: pr.refundRef, amountCents: pr.amountCents, status: pr.status, reason: 'Refunded at the provider', at: new Date(), settledAt: pr.status === 'succeeded' ? new Date() : undefined });
  }
  const refundedCents = refunds.filter((r) => r.status === 'succeeded').reduce((t, r) => t + r.amountCents, 0);
  if (refundedCents > 0 && ['succeeded', 'partially_refunded'].includes(status)) {
    const next = refundedCents >= p.amountCents ? 'refunded' : 'partially_refunded';
    if (next !== status) { status = next; events.push({ at: new Date(), source: src.source, eventId: src.eventId, status, note: `${formatEUR(refundedCents)} refunded` }); }
  }
  const changed = status !== p.status;
  await Payment.updateOne({ _id: p._id }, { $set: { ...set, status, refunds, refundedCents, flags: [...flags] }, ...(events.length ? { $push: { events: { $each: events } } } : {}) });
  const after = await Payment.findById(p._id).lean();
  if (changed) await onStatusChange(after, p.status);
  return { payment: after, changed };
}

/** Side effects of a status change: orders, payment requests, customers, emails. */
async function onStatusChange(p, from) {
  if (p.order) await syncOrderPayments(p.order);
  if (p.paymentRequest && p.status === 'succeeded') await PaymentRequest.updateOne({ _id: p.paymentRequest, status: { $ne: 'paid' } }, { $set: { status: 'paid', paidAt: new Date(), payment: p._id } });
  if (p.status === 'succeeded') {
    await sendEmail({ to: p.payer.email, template: 'payment-receipt', subject: `Payment received — ${formatEUR(p.amountCents)} (${p.reference})`, data: { paymentId: String(p._id), reference: p.reference, amount: formatEUR(p.amountCents), card: p.method?.last4 ? `${p.method.brand} •••• ${p.method.last4}` : null } });
    await sendEmail({ to: await notifyTo(), template: 'payment-notification', subject: `Online payment ${formatEUR(p.amountCents)} — ${p.reference}`, data: { paymentId: String(p._id) } });
  } else if (p.status === 'failed' && EVENT_EMAIL.failed && from !== 'failed') {
    await sendEmail({ to: await notifyTo(), template: 'payment-failed', subject: `Payment failed — ${p.reference} (${formatEUR(p.amountCents)})`, data: { paymentId: String(p._id), reason: p.failureReason } });
  } else if (['refunded', 'partially_refunded'].includes(p.status)) {
    await sendEmail({ to: p.payer.email, template: 'payment-refunded', subject: `Refund processed — ${p.reference}`, data: { paymentId: String(p._id), refunded: formatEUR(p.refundedCents) } });
  }
}

/** Recompute an order's payment status from its payments (never from the browser). */
export async function syncOrderPayments(orderId) {
  const o = await Order.findById(orderId);
  if (!o) return;
  const pays = await Payment.find({ order: String(o._id) }).lean();
  const paid = pays.filter((x) => ['succeeded', 'partially_refunded', 'refunded'].includes(x.status)).reduce((t, x) => t + x.amountCents, 0);
  const refunded = pays.reduce((t, x) => t + (x.refundedCents || 0), 0);
  const total = o.charges?.totalCents ?? o.totals?.total ?? 0;
  const net = paid - refunded;
  let ps = o.paymentStatus;
  if (refunded > 0 && net <= 0) ps = 'refunded';
  else if (refunded > 0) ps = 'partially_refunded';
  else if (paid >= total && total > 0 && !o.priceToBeConfirmed) ps = 'paid';
  else if (paid > 0) ps = 'deposit_paid';
  else if (pays.some((x) => x.status === 'pending')) ps = 'pending';
  else if (pays.some((x) => ['failed', 'cancelled', 'expired'].includes(x.status))) ps = 'failed';
  const from = o.status;
  o.amountPaidCents = paid;
  o.amountRefundedCents = refunded;
  o.paymentStatus = ps;
  // checkout payment completed → the order joins the normal confirmation queue
  if (o.status === 'pending_payment' && paid > 0) {
    o.status = 'pending_confirmation';
    o.statusHistory.push({ status: 'pending_confirmation', from, at: new Date(), by: 'payment', note: `${formatEUR(paid)} paid online` });
  }
  await o.save();
}

// ---------------------------------------------------------------- webhooks
const redact = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.map(redact) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /email|name|phone|address|card_number|cvc|cvv|pan/i.test(k) ? '[redacted]' : redact(x)]))) : v);

/** Webhook entry point: verify signature → store event once → apply. */
export async function handleWebhook(providerName, rawBody, headers) {
  const provider = getProvider();
  if (provider.name !== providerName || provider.name === 'none') throw notFound('Webhook');
  if (!Buffer.isBuffer(rawBody)) throw new AppError(400, 'bad_request', 'Raw body required');
  const evt = provider.parseWebhook({ rawBody, headers }); // throws 401 on a bad signature
  let rec;
  try {
    rec = await WebhookEvent.create({ provider: provider.name, eventId: evt.eventId, type: evt.type, providerRef: evt.providerRef, payload: redact(evt.raw) });
  } catch (e) {
    if (e.code === 11000) return { duplicate: true };
    throw e;
  }
  const finish = (status, result, extra = {}) => WebhookEvent.updateOne({ _id: rec._id }, { $set: { status, result, processedAt: new Date(), ...extra } });
  try {
    const p = await Payment.findOne({ provider: provider.name, providerRef: evt.providerRef }).lean();
    if (!p) { await finish('ignored', 'unknown payment'); return { ignored: true }; }
    // the event only tells us *something happened*; for payment events we also confirm with the provider (defence in depth)
    let state = evt.refund ? { refunds: [evt.refund] } : { status: evt.status, amountCents: evt.amountCents, currency: evt.currency, failureReason: evt.failureReason, method: evt.method };
    if (provider.capabilities.retrieve && !evt.refund) {
      const live = await provider.retrieve(evt.providerRef).catch(() => null);
      if (live) state = { ...live, failureReason: live.failureReason || evt.failureReason };
    }
    const r = await applyProviderState(p, state, { source: 'webhook', eventId: evt.eventId });
    await finish('processed', r.changed ? `status → ${r.payment.status}` : 'no change', { payment: String(p._id) });
    return { ok: true, status: r.payment.status };
  } catch (e) {
    await finish('failed', 'error', { error: String(e.message).slice(0, 300) });
    throw e;
  }
}

// ---------------------------------------------------------------- server-side verification
/** Ask the provider for the authoritative state (return page, admin “verify”, reconciliation). */
export async function verifyPayment(id, source = 'verify') {
  const p = await Payment.findById(id).lean();
  if (!p) throw notFound('Payment');
  if (!p.providerRef) return { payment: p, changed: false };
  const provider = getProvider(p.provider);
  if (!provider.capabilities.retrieve) return { payment: p, changed: false };
  const live = await provider.retrieve(p.providerRef);
  return applyProviderState(p, live, { source });
}

/** Public status for the return page: verifies server-side while still pending. Requires the payment's view token. */
export async function paymentStatus(id, token) {
  let p = /^[a-f0-9]{24}$/.test(String(id)) ? await Payment.findById(String(id)).lean() : null;
  if (!p || !token || p.viewToken !== String(token)) throw notFound('Payment');
  if (['created', 'pending'].includes(p.status) && p.providerRef) p = (await verifyPayment(p._id, 'verify').catch(() => ({ payment: p }))).payment;
  const order = p.order ? await Order.findById(p.order, { number: 1, viewToken: 1 }).lean() : null;
  return {
    id: String(p._id), status: p.status, reference: p.reference, amountCents: p.amountCents, currency: p.currency, payerName: p.payer?.name, purpose: p.purpose,
    failureReason: ['failed', 'cancelled', 'expired'].includes(p.status) ? p.failureReason || null : null, card: p.method?.last4 ? `${p.method.brand} •••• ${p.method.last4}` : null,
    order: order ? { number: order.number, href: `/order/${order.number}/confirmation/?t=${order.viewToken}` } : null, updatedAt: p.updatedAt,
  };
}

/** Re-check payments stuck in created/pending (missed webhooks) and expire abandoned sessions. */
export async function reconcile({ olderThanMinutes = 10 } = {}) {
  const provider = getProvider();
  if (!provider.capabilities.retrieve) return { checked: 0, updated: 0 };
  const stale = await Payment.find({ provider: provider.name, status: { $in: ['created', 'pending'] }, updatedAt: { $lt: new Date(Date.now() - olderThanMinutes * 60_000) } }).limit(200).lean();
  let updated = 0;
  for (const p of stale) {
    try {
      if (!p.providerRef) { await applyProviderState(p, { status: 'failed', failureReason: 'Session was never created' }, { source: 'reconcile' }); updated++; continue; }
      const r = await verifyPayment(p._id, 'reconcile');
      if (r.changed) updated++;
    } catch (e) { logger.warn({ err: e.message, payment: String(p._id) }, 'reconcile failed for payment'); }
  }
  return { checked: stale.length, updated };
}

// ---------------------------------------------------------------- refunds
export async function refundPayment(user, id, { amountCents, reason }, idempotencyKey) {
  const p = await Payment.findById(id).lean();
  if (!p) throw notFound('Payment');
  const provider = getProvider(p.provider);
  if (!provider.capabilities.refunds || !provider.refund) throw new AppError(422, 'refunds_unsupported', 'This provider does not support refunds through the API — refund in the provider dashboard and record it here');
  if (!['succeeded', 'partially_refunded'].includes(p.status)) throw new AppError(409, 'not_refundable', 'Only successful payments can be refunded');
  const key = idempotencyKey || crypto.randomUUID();
  const prior = (p.refunds || []).find((r) => r.idempotencyKey === key);
  if (prior) return { payment: p, refund: prior, duplicate: true };
  const reserved = (p.refunds || []).filter((r) => r.status !== 'failed').reduce((t, r) => t + r.amountCents, 0);
  if (amountCents > p.amountCents - reserved) throw unprocessable('Refund too large', [{ path: 'amountCents', message: `At most ${formatEUR(p.amountCents - reserved)} can still be refunded` }]);
  if (!provider.capabilities.partialRefunds && amountCents !== p.amountCents) throw unprocessable('Partial refunds are not supported by this provider', [{ path: 'amountCents', message: 'Refund the full amount' }]);
  const r = await provider.refund({ providerRef: p.providerRef, amountCents, reason, idempotencyKey: `${String(p._id)}:${key}` });
  const refund = { refundRef: r.refundRef, amountCents, status: r.status, reason, idempotencyKey: key, by: user.id, byName: user.name, at: new Date(), settledAt: r.status === 'succeeded' ? new Date() : undefined };
  await Payment.updateOne({ _id: p._id, 'refunds.refundRef': { $ne: r.refundRef } }, { $push: { refunds: refund, events: { at: new Date(), source: 'staff', by: user.name, status: p.status, note: `Refund of ${formatEUR(amountCents)} requested` } } });
  const fresh = await Payment.findById(p._id).lean();
  // the refund may already be settled (provider webhook) — reconcile the payment status either way
  const { payment } = await applyProviderState(fresh, { refunds: [{ refundRef: r.refundRef, amountCents, status: (fresh.refunds.find((x) => x.refundRef === r.refundRef) || refund).status }] }, { source: 'verify' });
  return { payment, refund };
}

/** Record a refund made outside the API (provider dashboard, bank transfer). */
export async function recordManualRefund(user, id, { amountCents, reason, reference }) {
  const p = await Payment.findById(id).lean();
  if (!p) throw notFound('Payment');
  if (!['succeeded', 'partially_refunded'].includes(p.status)) throw new AppError(409, 'not_refundable', 'Only successful payments can be refunded');
  const done = (p.refunds || []).filter((r) => r.status !== 'failed').reduce((t, r) => t + r.amountCents, 0);
  if (amountCents > p.amountCents - done) throw unprocessable('Refund too large', [{ path: 'amountCents', message: `At most ${formatEUR(p.amountCents - done)} can still be refunded` }]);
  await Payment.updateOne({ _id: p._id }, { $push: { refunds: { refundRef: `manual-${reference || crypto.randomBytes(4).toString('hex')}`, amountCents, status: 'succeeded', reason, manual: true, by: user.id, byName: user.name, at: new Date(), settledAt: new Date() } } });
  return applyProviderState(await Payment.findById(p._id).lean(), {}, { source: 'verify' });
}

export const linkCustomer = async (email) => (email ? (await Customer.findOne({ email: String(email).toLowerCase() }, { _id: 1 }).lean())?._id : undefined);
