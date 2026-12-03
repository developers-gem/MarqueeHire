// @ts-check
/**
 * Payment requests ("pay links"): staff set the amount + reference; the customer receives /pay/{token}.
 * The token is random (256-bit) and only its hash is stored; links expire; the amount cannot be changed by the customer.
 */
import crypto from 'node:crypto';
import { PaymentRequest, Order, Quote, Payment, nextNumber } from '../../models/index.js';
import { AppError, notFound } from '../../lib/errors.js';
import { sha256 } from '../../lib/tokens.js';
import { getSetting } from '../settings.js';
import { config } from '../../config.js';
import { formatEUR } from '#shared/money';
import { sendEmail } from '../email.js';
import { upsertFromContact } from '../customers.js';
import { createPayment } from './index.js';
import { escapeRegex, sortSpec } from '../../lib/listQuery.js';

const link = (token) => `${config.SITE_URL.replace(/\/$/, '')}/pay/${token}/`;
const view = (r) => ({ ...r, id: String(r._id), tokenHash: undefined });

async function expireOld() { await PaymentRequest.updateMany({ status: 'open', expiresAt: { $lt: new Date() } }, { $set: { status: 'expired' } }); }

/** Outstanding balance for an order (confirmed total minus net payments). */
export async function orderBalance(o) {
  const total = o.charges?.totalCents ?? o.totals?.total ?? 0;
  return Math.max(0, total - (o.amountPaidCents || 0) + (o.amountRefundedCents || 0));
}

/**
 * @param {any} user
 * @param {{ amountCents: number, reference?: string, description?: string, email?: string, name?: string, kind?: string, order?: string, quote?: string, expiresInDays?: number, send?: boolean }} b
 */
export async function create(user, b) {
  const s = await getSetting('payments');
  let { reference, email, name, description } = b;
  let order = null;
  let quote = null;
  if (b.order) {
    order = await Order.findById(b.order).lean();
    if (!order) throw notFound('Order');
    if (['cancelled', 'unavailable'].includes(order.status)) throw new AppError(409, 'order_closed', `This order is ${order.status} — it cannot be paid`);
    reference ||= order.number;
    email ||= order.customer?.email;
    name ||= `${order.customer?.firstName || ''} ${order.customer?.lastName || ''}`.trim();
    description ||= `${b.kind === 'deposit' ? 'Deposit' : b.kind === 'balance' ? 'Balance' : 'Payment'} for order ${order.number} (hire ${order.hireStart || order.hireDate})`;
  }
  if (b.quote) {
    quote = await Quote.findById(b.quote).populate('customer', 'name email').lean();
    if (!quote) throw notFound('Quote');
    reference ||= quote.number;
    email ||= quote.customer?.email;
    name ||= quote.customer?.name;
    description ||= `${b.kind === 'deposit' ? 'Deposit' : 'Payment'} for quote ${quote.number} — ${quote.title}`;
  }
  if (!reference) throw new AppError(422, 'validation_failed', 'Reference required', [{ path: 'reference', message: 'Enter the AIO reference this payment is for' }]);
  if (!email) throw new AppError(422, 'validation_failed', 'Email required', [{ path: 'email', message: 'Enter the customer’s email address' }]);
  if (b.amountCents > s.maxAmountCents) throw new AppError(422, 'validation_failed', 'Amount too large', [{ path: 'amountCents', message: `The maximum online payment is ${formatEUR(s.maxAmountCents)}` }]);
  const customer = await upsertFromContact({ name: name || email, email }, 'staff').catch(() => null);
  const token = crypto.randomBytes(32).toString('base64url');
  const r = await PaymentRequest.create({
    number: await nextNumber('payreq', 'PR'), tokenHash: sha256(token), reference: reference.toUpperCase().replace(/\s+/g, ''), description, amountCents: b.amountCents, kind: b.kind || 'full',
    customer: customer?._id, email, name, order: order ? String(order._id) : undefined, quote: quote?._id, enquiry: quote?.enquiry,
    expiresAt: new Date(Date.now() + (b.expiresInDays || s.requestLinkDays || 14) * 86400_000), createdBy: user.id, createdByName: user.name,
  });
  if (b.send !== false) await deliver(r, token);
  return { request: view(r.toObject()), url: link(token) };
}

async function deliver(r, token) {
  await sendEmail({ to: r.email, template: 'payment-request', subject: `Payment request ${r.reference} — ${formatEUR(r.amountCents)}`, data: { name: r.name, reference: r.reference, description: r.description, amount: formatEUR(r.amountCents), link: link(token), expires: r.expiresAt.toISOString().slice(0, 10) } });
  await PaymentRequest.updateOne({ _id: r._id }, { $inc: { sentCount: 1 }, $set: { lastSentAt: new Date() } });
}

/** Resending issues a fresh token (old links stop working) — we never keep tokens in clear text to resend. */
export async function resend(id) {
  await expireOld();
  const r = await PaymentRequest.findById(id);
  if (!r) throw notFound('Payment request');
  if (r.status !== 'open') throw new AppError(409, 'not_open', `This request is ${r.status}`);
  const token = crypto.randomBytes(32).toString('base64url');
  r.tokenHash = sha256(token);
  await r.save();
  await deliver(r, token);
  return { request: view(r.toObject()), url: link(token) };
}

export async function cancel(id) {
  const r = await PaymentRequest.findOneAndUpdate({ _id: id, status: 'open' }, { $set: { status: 'cancelled' } }, { returnDocument: 'after' }).lean();
  if (!r) throw new AppError(409, 'not_open', 'Only open requests can be cancelled');
  return view(r);
}

export async function list(q) {
  await expireOld();
  const f = {};
  if (q.status) f.status = q.status;
  if (q.order) f.order = q.order;
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); f.$or = [{ reference: rx }, { email: rx }, { name: rx }, { number: rx }]; }
  const [items, total] = await Promise.all([PaymentRequest.find(f).sort(sortSpec(q.sort)).skip((q.page - 1) * q.limit).limit(q.limit).lean(), PaymentRequest.countDocuments(f)]);
  return { data: items.map(view), meta: { total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)) } };
}

// ---------------------------------------------------------------- public (customer) side
async function byToken(token) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(String(token))) throw notFound('Payment link');
  await expireOld();
  const r = await PaymentRequest.findOne({ tokenHash: sha256(token) }).lean();
  if (!r) throw notFound('Payment link');
  return r;
}
export async function publicView(token) {
  const r = await byToken(token);
  const paid = r.status === 'paid' || (r.payment && (await Payment.exists({ _id: r.payment, status: 'succeeded' })));
  return { reference: r.reference, description: r.description, amountCents: r.amountCents, currency: r.currency, status: paid ? 'paid' : r.status, name: r.name, expiresAt: r.expiresAt };
}
export async function pay(token, idempotencyKey) {
  const r = await byToken(token);
  if (r.status !== 'open') throw new AppError(409, `request_${r.status}`, r.status === 'paid' ? 'This payment has already been made — thank you.' : 'This payment link has expired or been cancelled. Please contact us for a new one.');
  return createPayment({
    purpose: 'payment_request', amountCents: r.amountCents, reference: r.reference, description: r.description || `Payment ${r.reference}`,
    payer: { name: r.name, email: r.email }, customer: r.customer, order: r.order, paymentRequest: r._id,
    idempotencyKey: idempotencyKey ? `pr:${r._id}:${idempotencyKey}` : undefined, returnPath: '/pay-online/confirmation/',
  });
}
