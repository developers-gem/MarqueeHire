// @ts-check
/**
 * SANDBOX payment gateway + its adapter.
 *
 * Stands in for the client's (not yet confirmed) hosted-payment provider so the full flow — server-side session
 * creation, hosted card page with 3-D Secure, signed webhooks, server-side verification, refunds, failures and
 * expiries — can be built and tested end to end. It behaves like a real provider:
 *   - the card form lives on the "gateway" page (/api/v1/sandbox-gateway/pay/:session), never on our site; only
 *     brand + last 4 digits are reported back (the full number/CVC are discarded immediately);
 *   - webhooks are signed: header `Sandbox-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`,
 *     5-minute timestamp tolerance; events carry unique ids (replays are deduplicated by the receiver);
 *   - `retrieve` is the server-to-server source of truth; `refund` is idempotent per idempotency key.
 * Test cards are listed in docs/PAYMENTS.md. It refuses to run on the live site (config.js / provider.js guards).
 */
import crypto from 'node:crypto';
import { SandboxSession } from '../../models/index.js';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

export const WEBHOOK_SECRET = config.PAYMENT_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');
const TOLERANCE_S = 300;
const SESSION_MINUTES = 30;
const rid = (p) => `${p}_${crypto.randomBytes(10).toString('hex')}`;

export const TEST_CARDS = {
  '4242424242424242': { outcome: 'succeeded', label: 'Visa — payment succeeds' },
  '5555555555554444': { outcome: 'succeeded', label: 'Mastercard — payment succeeds' },
  '4000002760003184': { outcome: 'challenge', label: 'Visa — 3-D Secure challenge (approve or fail it)' },
  '4000000000000002': { outcome: 'failed', reason: 'Card declined', label: 'Card declined' },
  '4000000000009995': { outcome: 'failed', reason: 'Insufficient funds', label: 'Insufficient funds' },
  '4000000000000069': { outcome: 'failed', reason: 'Card expired', label: 'Expired card' },
};
const brandOf = (n) => (n.startsWith('4') ? 'visa' : /^5[1-5]/.test(n) ? 'mastercard' : /^3[47]/.test(n) ? 'amex' : 'card');
const luhn = (n) => { let s = 0; let alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = Number(n[i]); if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return s % 10 === 0; };

/** Sign a webhook body exactly as the gateway does (exported for tests). */
export function signWebhook(body, t = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET) {
  return `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}

// ---------------------------------------------------------------- gateway side ("the provider's servers")
async function dispatch(type, session, extra = {}) {
  const body = JSON.stringify({ id: rid('evt'), type, created: Math.floor(Date.now() / 1000), data: { session: session._id, status: session.status, amount: session.amountCents, currency: session.currency, failure_reason: session.failureReason || null, card: session.card?.last4 ? session.card : null, ...extra } });
  const headers = { 'content-type': 'application/json', 'sandbox-signature': signWebhook(body) };
  try {
    if (config.SANDBOX_WEBHOOK_URL) await fetch(config.SANDBOX_WEBHOOK_URL, { method: 'POST', headers, body, signal: AbortSignal.timeout(10_000) });
    else await (await import('./index.js')).handleWebhook('sandbox', Buffer.from(body), headers);
  } catch (e) { logger.warn({ err: e.message, type }, 'sandbox webhook delivery failed (reconciliation will catch up)'); }
}

export const gateway = {
  async session(id) {
    const s = await SandboxSession.findById(String(id));
    if (s && ['open', 'requires_action'].includes(s.status) && s.expiresAt < new Date()) {
      s.status = 'expired';
      await s.save();
      await dispatch('payment.expired', s);
    }
    return s;
  },
  /** Card form submitted on the hosted page. Card number/CVC are only inspected, never stored. */
  async pay(id, { number, expiry, cvc, suppressWebhook = false }) {
    const s = await this.session(id);
    if (!s || s.status !== 'open') return s;
    const n = String(number || '').replace(/\D/g, '');
    if (n.length < 13 || !luhn(n)) return Object.assign(s.toObject(), { formError: 'Card number is not valid' });
    if (!/^(0[1-9]|1[0-2])\s*\/\s*\d{2}$/.test(String(expiry || ''))) return Object.assign(s.toObject(), { formError: 'Expiry must be MM/YY' });
    if (!/^\d{3,4}$/.test(String(cvc || ''))) return Object.assign(s.toObject(), { formError: 'Security code must be 3 or 4 digits' });
    const t = TEST_CARDS[n] || { outcome: 'succeeded' };
    s.card = { brand: brandOf(n), last4: n.slice(-4) };
    s.metadata = { ...(s.metadata || {}), suppressWebhook: Boolean(suppressWebhook) };
    if (t.outcome === 'challenge') s.status = 'requires_action';
    else { s.status = t.outcome; s.failureReason = t.reason; }
    s.markModified('metadata');
    await s.save();
    if (s.status !== 'requires_action' && !suppressWebhook) await dispatch(`payment.${s.status}`, s);
    return s;
  },
  async challenge(id, approve) {
    const s = await this.session(id);
    if (!s || s.status !== 'requires_action') return s;
    s.status = approve ? 'succeeded' : 'failed';
    if (!approve) s.failureReason = '3-D Secure authentication failed';
    await s.save();
    if (!s.metadata?.suppressWebhook) await dispatch(`payment.${s.status}`, s);
    return s;
  },
  async cancel(id) {
    const s = await this.session(id);
    if (!s || !['open', 'requires_action'].includes(s.status)) return s;
    s.status = 'cancelled';
    await s.save();
    await dispatch('payment.cancelled', s);
    return s;
  },
};

// ---------------------------------------------------------------- adapter (what our API calls)
/** @type {import('./provider.js').PaymentProvider} */
export const sandboxProvider = {
  name: 'sandbox',
  label: 'Sandbox test gateway',
  capabilities: { refunds: true, partialRefunds: true, hostedPage: true, retrieve: true },

  async createSession({ paymentId, amountCents, currency, reference, description, customerEmail, returnUrl, cancelUrl, idempotencyKey, metadata }) {
    if (!Number.isInteger(amountCents) || amountCents < 50) throw new AppError(422, 'invalid_amount', 'Invalid amount');
    const existing = idempotencyKey && (await SandboxSession.findOne({ idempotencyKey }).lean());
    const s = existing || (await SandboxSession.create({
      _id: rid('sbx_sess'), amountCents, currency, reference, description, customerEmail, returnUrl, cancelUrl, idempotencyKey,
      metadata: { ...(metadata || {}), paymentId }, expiresAt: new Date(Date.now() + SESSION_MINUTES * 60_000),
    }));
    return { providerRef: s._id, redirectUrl: `/api/v1/sandbox-gateway/pay/${s._id}`, expiresAt: s.expiresAt };
  },

  async retrieve(providerRef) {
    const s = await gateway.session(providerRef);
    if (!s) throw new AppError(404, 'not_found', 'Unknown sandbox session');
    const status = s.status === 'open' || s.status === 'requires_action' ? 'pending' : s.status;
    return { status, amountCents: s.amountCents, currency: s.currency, failureReason: s.failureReason, method: s.card?.last4 ? { ...s.card, type: 'card' } : undefined, refunds: (s.refunds || []).map((r) => ({ refundRef: r.id, amountCents: r.amount, status: r.status })) };
  },

  parseWebhook({ rawBody, headers }) {
    const sig = String(headers['sandbox-signature'] || '');
    const m = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(sig);
    const bad = (msg) => Object.assign(new AppError(401, 'invalid_signature', msg), { securityEvent: true });
    if (!m) throw bad('Missing or malformed webhook signature');
    if (Math.abs(Date.now() / 1000 - Number(m[1])) > TOLERANCE_S) throw bad('Webhook timestamp outside tolerance');
    const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${m[1]}.${rawBody.toString('utf8')}`).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(m[2], 'hex'), Buffer.from(expected, 'hex'))) throw bad('Invalid webhook signature');
    const evt = JSON.parse(rawBody.toString('utf8'));
    const d = evt.data || {};
    const base = { eventId: String(evt.id), type: String(evt.type), providerRef: String(d.session), amountCents: d.amount, currency: d.currency, raw: evt };
    if (evt.type.startsWith('refund.')) return { ...base, refund: { refundRef: d.refund.id, amountCents: d.refund.amount, status: d.refund.status } };
    return { ...base, status: evt.type.split('.')[1], failureReason: d.failure_reason || undefined, method: d.card ? { ...d.card, type: 'card' } : undefined };
  },

  async refund({ providerRef, amountCents, idempotencyKey }) {
    const s = await SandboxSession.findById(String(providerRef));
    if (!s || s.status !== 'succeeded') throw new AppError(409, 'not_refundable', 'Only successful payments can be refunded');
    const prior = (s.refunds || []).find((r) => r.idempotencyKey === idempotencyKey);
    if (prior) return { refundRef: prior.id, amountCents: prior.amount, status: prior.status };
    const refunded = (s.refunds || []).filter((r) => r.status !== 'failed').reduce((t, r) => t + r.amount, 0);
    if (amountCents > s.amountCents - refunded) throw new AppError(422, 'refund_too_large', 'Refund exceeds the amount still refundable');
    const r = { id: rid('sbx_re'), amount: amountCents, status: 'pending', idempotencyKey, at: new Date() };
    s.refunds.push(r);
    s.markModified('refunds');
    await s.save();
    // the "bank" settles the refund shortly after; the webhook confirms it
    setImmediate(async () => {
      const fresh = await SandboxSession.findById(s._id);
      const x = fresh.refunds.find((y) => y.id === r.id);
      x.status = 'succeeded';
      fresh.markModified('refunds');
      await fresh.save();
      await dispatch('refund.succeeded', fresh, { refund: { id: r.id, amount: r.amount, status: 'succeeded' } });
    });
    return { refundRef: r.id, amountCents, status: 'pending' };
  },
};
