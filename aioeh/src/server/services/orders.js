// @ts-check
/** Orders (request-to-book workflow) and the read-only payments ledger. */
import { Order, Payment, PaymentRequest, WebhookEvent, Customer } from '../models/index.js';
import { calculateCharges } from '#shared/hire';
import { getSetting } from './settings.js';
import { formatEUR } from '#shared/money';
import { csvCell } from './enquiries.js';
import { unprocessable } from '../lib/errors.js';
import { AppError, notFound } from '../lib/errors.js';
import { escapeRegex, sortSpec } from '../lib/listQuery.js';
import { sendEmail } from './email.js';

export const ORDER_FLOW = {
  pending_payment: ['pending_confirmation', 'cancelled'],
  pending_confirmation: ['confirmed', 'unavailable', 'cancelled'],
  confirmed: ['ready', 'cancelled'],
  ready: ['out', 'cancelled'],
  out: ['returned'],
  returned: ['closed'],
  unavailable: [], cancelled: [], closed: [],
};
const ORDER_EMAIL = { confirmed: 'Your order is confirmed', unavailable: 'Update on your order', ready: 'Your order is ready for collection', cancelled: 'Your order has been cancelled' };
const strip = (o) => ({ ...o, id: String(o._id), viewToken: undefined, idempotencyKey: undefined });

export async function list(q) {
  const f = {};
  if (q.status) f.status = q.status;
  if (q.customer) f.customerId = q.customer;
  if (q.hireFrom || q.hireTo) f.hireDate = { ...(q.hireFrom ? { $gte: q.hireFrom } : {}), ...(q.hireTo ? { $lte: q.hireTo } : {}) };
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); f.$or = ['number', 'customer.email', 'customer.lastName', 'customer.firstName'].map((k) => ({ [k]: rx })); }
  const [items, total] = await Promise.all([Order.find(f).sort(sortSpec(q.sort)).skip((q.page - 1) * q.limit).limit(q.limit).lean(), Order.countDocuments(f)]);
  return { data: items.map(strip), meta: { total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)), flow: ORDER_FLOW } };
}

export async function setStatus(user, id, { status, note, notifyCustomer }) {
  const o = await Order.findById(id);
  if (!o) throw notFound('Order');
  if (!(ORDER_FLOW[o.status] || []).includes(status)) throw new AppError(409, 'invalid_transition', `An order that is “${o.status.replace(/_/g, ' ')}” cannot move to “${status.replace(/_/g, ' ')}”`);
  const from = o.status;
  o.status = status;
  o.statusHistory.push({ status, from, at: new Date(), by: user.name, note });
  if (note) o.staffNotes.push({ text: note, by: user.id, byName: user.name, at: new Date() });
  await o.save();
  if (notifyCustomer && ORDER_EMAIL[status]) await sendEmail({ to: o.customer.email, template: `order-${status}`, subject: `${ORDER_EMAIL[status]} — ${o.number}`, data: { orderId: String(o._id), note } });
  return { order: o, from };
}

export async function addNote(user, id, text) {
  const o = await Order.findByIdAndUpdate(id, { $push: { staffNotes: { text, by: user.id, byName: user.name, at: new Date() } } }, { returnDocument: 'after' }).lean();
  if (!o) throw notFound('Order');
  return o.staffNotes;
}

export async function get(id) {
  const o = await Order.findById(id).lean();
  if (!o) throw notFound('Order');
  const [payments, requests] = await Promise.all([Payment.find({ order: String(o._id) }).sort({ createdAt: -1 }).lean(), PaymentRequest.find({ order: String(o._id) }).sort({ createdAt: -1 }).lean()]);
  const total = o.charges?.totalCents ?? o.totals?.total ?? 0;
  return {
    ...strip(o), payments: payments.map(strip), paymentRequests: requests.map((r) => ({ ...r, id: String(r._id), tokenHash: undefined })),
    nextStatuses: ORDER_FLOW[o.status] || [], balanceCents: Math.max(0, total - (o.amountPaidCents || 0) + (o.amountRefundedCents || 0)),
  };
}

/**
 * The office confirms prices the website could not calculate (quote-only items, delivery) or adds adjustments.
 * Charges are recomputed on the server; the order then has a final total to request payment against.
 */
export async function confirmPricing(user, id, b) {
  const o = await Order.findById(id);
  if (!o) throw notFound('Order');
  if (['cancelled', 'unavailable', 'closed'].includes(o.status)) throw new AppError(409, 'closed', `This order is ${o.status}`);
  const c = await getSetting('commerce');
  const quoteItems = (o.quoteItems || []).map((q) => { const set = b.quoteItems?.find((x) => x.id === q.id); return set ? { ...q, unitPriceExVatCents: set.unitPriceExVatCents, priced: true } : q; });
  const unpriced = quoteItems.filter((q) => !q.priced);
  if (unpriced.length) throw unprocessable('Price every quote item', unpriced.map((q) => ({ path: `quoteItems.${q.id}`, message: `Enter a price for ${q.name}` })));
  const lines = [...o.items.map((l) => ({ qty: l.qty, unitPriceExVatCents: l.unitPriceExVatCents, pricingUnit: l.pricingUnit, mode: 'order' })), ...quoteItems.map((q) => ({ qty: q.qty, unitPriceExVatCents: q.unitPriceExVatCents, pricingUnit: q.pricingUnit, mode: 'order' }))];
  const base = calculateCharges({ lines, hireStart: o.hireStart || o.hireDate, hireEnd: o.hireEnd, fulfilment: 'collection', commerce: c });
  const deliveryFee = o.fulfilment === 'delivery' ? b.deliveryFeeExVatCents ?? (o.charges?.delivery?.status === 'priced' ? o.charges.delivery.feeExVatCents : null) : 0;
  if (deliveryFee == null) throw unprocessable('Enter the delivery charge', [{ path: 'deliveryFeeExVatCents', message: 'Enter the delivery & collection charge (0 if free)' }]);
  const adjustments = (b.adjustments || []).filter((x) => x.label && x.amountExVatCents);
  const subtotal = base.itemsExVatCents + base.damageWaiverExVatCents + deliveryFee + adjustments.reduce((t, x) => t + x.amountExVatCents, 0);
  if (subtotal < 0) throw unprocessable('Total cannot be negative');
  const vat = Math.round((subtotal * base.vatRate) / 100);
  const before = o.charges?.totalCents ?? o.totals?.total;
  o.quoteItems = quoteItems;
  o.charges = { ...base, delivery: { status: o.fulfilment === 'delivery' ? 'priced' : 'none', feeExVatCents: deliveryFee, label: o.fulfilment === 'delivery' ? 'Delivery & collection (confirmed)' : 'Collection' }, adjustments, subtotalExVatCents: subtotal, vatCents: vat, totalCents: subtotal + vat, priceToBeConfirmed: false, quoteLineCount: 0, payment: { mode: 'request', amountCents: 0, reason: 'Confirmed by the office' }, confirmedBy: user.name, confirmedAt: new Date() };
  o.markModified('charges'); o.markModified('quoteItems');
  o.totals = { subtotalExVat: subtotal, vat, total: subtotal + vat, vatRate: base.vatRate, currency: 'EUR' };
  o.priceToBeConfirmed = false;
  o.statusHistory.push({ status: o.status, from: o.status, at: new Date(), by: user.name, note: `Pricing confirmed: ${formatEUR(subtotal + vat)} inc VAT${before != null ? ` (was ${formatEUR(before)})` : ''}` });
  await o.save();
  return { order: o.toObject(), before };
}

const PAID = ['succeeded', 'partially_refunded', 'refunded'];
export function paymentFilter(q) {
  const f = {};
  if (q.status) f.status = q.status === 'paid' ? { $in: PAID } : q.status;
  if (q.purpose) f.purpose = q.purpose;
  if (q.provider) f.provider = q.provider;
  if (q.order) f.order = q.order;
  if (q.customer) f.customer = q.customer;
  if (q.refund === 'none') f.refundedCents = { $in: [0, null] };
  else if (q.refund === 'pending') f['refunds.status'] = 'pending';
  else if (q.refund === 'partial') f.status = 'partially_refunded';
  else if (q.refund === 'full') f.status = 'refunded';
  if (q.flagged) f['flags.0'] = { $exists: true };
  if (q.from || q.to) f.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); f.$or = ['reference', 'payer.name', 'payer.email', 'providerRef', 'method.last4'].map((k) => ({ [k]: rx })); }
  return f;
}

export async function listPayments(q) {
  const f = paymentFilter(q);
  const [items, total, sums] = await Promise.all([
    Payment.find(f, { events: 0 }).sort(sortSpec(q.sort)).skip((q.page - 1) * q.limit).limit(q.limit).lean(), Payment.countDocuments(f),
    Payment.aggregate([{ $match: { status: { $in: PAID } } }, { $group: { _id: null, sum: { $sum: '$amountCents' }, n: { $sum: 1 } } }]),
  ]);
  return { data: items.map(strip), meta: { total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)), succeeded: { amountCents: sums[0]?.sum || 0, count: sums[0]?.n || 0 } } };
}

/** Dashboard figures: received today / 30 days, refunds, failures, pending, flagged, open payment links. */
export async function paymentSummary() {
  const sod = new Date(); sod.setHours(0, 0, 0, 0);
  const d30 = new Date(Date.now() - 30 * 86400_000);
  const agg = (match) => Payment.aggregate([{ $match: match }, { $group: { _id: null, sum: { $sum: '$amountCents' }, refunded: { $sum: '$refundedCents' }, n: { $sum: 1 } } }]).then((r) => ({ amountCents: r[0]?.sum || 0, refundedCents: r[0]?.refunded || 0, count: r[0]?.n || 0 }));
  const [today, last30, failed30, pending, flagged, refundsPending, openRequests, byStatus, recent] = await Promise.all([
    agg({ status: { $in: PAID }, paidAt: { $gte: sod } }), agg({ status: { $in: PAID }, paidAt: { $gte: d30 } }),
    agg({ status: { $in: ['failed', 'cancelled', 'expired'] }, createdAt: { $gte: d30 } }), agg({ status: { $in: ['created', 'pending'] } }),
    Payment.countDocuments({ 'flags.0': { $exists: true } }), Payment.countDocuments({ 'refunds.status': 'pending' }),
    PaymentRequest.aggregate([{ $match: { status: 'open', expiresAt: { $gt: new Date() } } }, { $group: { _id: null, sum: { $sum: '$amountCents' }, n: { $sum: 1 } } }]),
    Payment.aggregate([{ $group: { _id: '$status', n: { $sum: 1 }, sum: { $sum: '$amountCents' } } }]),
    WebhookEvent.find({}, { provider: 1, type: 1, status: 1, receivedAt: 1, result: 1 }).sort({ receivedAt: -1 }).limit(10).lean(),
  ]);
  return {
    today, last30, failed30, pending, flagged, refundsPending,
    openRequests: { amountCents: openRequests[0]?.sum || 0, count: openRequests[0]?.n || 0 },
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, { count: s.n, amountCents: s.sum }])),
    recentWebhooks: recent.map((w) => ({ ...w, id: String(w._id) })),
  };
}

export async function getPayment(id) {
  const x = await Payment.findById(id).lean();
  if (!x) throw notFound('Payment');
  const [order, request, customer, webhooks] = await Promise.all([
    x.order ? Order.findById(x.order, { number: 1, status: 1, paymentStatus: 1, hireStart: 1, hireDate: 1, charges: 1, totals: 1 }).lean() : null,
    x.paymentRequest ? PaymentRequest.findById(x.paymentRequest, { number: 1, reference: 1, status: 1, kind: 1 }).lean() : null,
    x.customer ? Customer.findById(x.customer, { name: 1, email: 1 }).lean() : null,
    x.providerRef ? WebhookEvent.find({ providerRef: x.providerRef }, { payload: 0 }).sort({ receivedAt: 1 }).lean() : [],
  ]);
  return {
    ...strip(x), order: order ? { id: String(order._id), number: order.number, status: order.status, paymentStatus: order.paymentStatus, totalCents: order.charges?.totalCents ?? order.totals?.total } : null,
    paymentRequest: request ? { ...request, id: String(request._id) } : null, customer: customer ? { id: String(customer._id), name: customer.name, email: customer.email } : null,
    webhooks: webhooks.map((w) => ({ id: String(w._id), eventId: w.eventId, type: w.type, status: w.status, result: w.result, receivedAt: w.receivedAt })),
    refundableCents: ['succeeded', 'partially_refunded'].includes(x.status) ? x.amountCents - (x.refunds || []).filter((r) => r.status !== 'failed').reduce((t, r) => t + r.amountCents, 0) : 0,
  };
}

export async function exportPaymentsCsv(q) {
  const items = await Payment.find(paymentFilter(q), { events: 0 }).sort({ createdAt: -1 }).limit(20_000).lean();
  const cols = [
    ['Created', (p) => p.createdAt], ['Paid', (p) => p.paidAt], ['Status', (p) => p.status], ['Purpose', (p) => p.purpose], ['Reference', (p) => p.reference],
    ['Amount (EUR)', (p) => (p.amountCents / 100).toFixed(2)], ['Refunded (EUR)', (p) => ((p.refundedCents || 0) / 100).toFixed(2)], ['Currency', (p) => p.currency],
    ['Payer', (p) => p.payer?.name], ['Email', (p) => p.payer?.email], ['Card', (p) => (p.method?.last4 ? `${p.method.brand} ${p.method.last4}` : '')],
    ['Provider', (p) => p.provider], ['Provider reference', (p) => p.providerRef], ['Failure reason', (p) => p.failureReason], ['Flags', (p) => (p.flags || []).join(' ')],
  ];
  const rows = [cols.map(([h]) => h), ...items.map((p) => cols.map(([, f]) => f(p)))];
  return { count: items.length, csv: '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') };
}
