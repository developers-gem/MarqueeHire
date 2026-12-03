// @ts-check
import * as enquiries from '../services/enquiries.js';
import * as quotes from '../services/quotes.js';
import * as customers from '../services/customers.js';
import * as orders from '../services/orders.js';
import * as payments from '../services/payments/index.js';
import * as paymentRequests from '../services/payments/requests.js';
import { providerInfo } from '../services/payments/provider.js';
import { verifyTurnstile } from '../services/captcha.js';
import { audit, diff } from '../services/audit.js';
import { securityEvent } from '../services/security.js';
import { AppError } from '../lib/errors.js';

// ---------------------------------------------------------------- enquiries
/** Public: visitors submit an enquiry. Honeypot + optional Turnstile + rate limit; returns the reference number. */
export async function submitEnquiry(req, res) {
  const b = req.body;
  if (b.company_website) {
    await securityEvent(req, 'spam.honeypot', { level: 'info', summary: 'Enquiry dropped by honeypot' });
    return res.status(201).json({ data: { ok: true, reference: null } });
  }
  if (!(await verifyTurnstile(b.turnstileToken, req.ip))) throw new AppError(400, 'captcha_failed', 'Please complete the spam check and try again');
  const { consent, page, utm, company_website, turnstileToken, ...fields } = b;
  const e = await enquiries.createFromWebsite(fields, { source: 'api', consent, data: fields, meta: { ip: req.ip, userAgent: req.get('user-agent'), referrer: req.get('referer'), page, utm } });
  res.status(201).json({ data: { ok: true, reference: e.number, message: 'Thanks — we’ve received your enquiry and will be in touch within one working day.' } });
}
export async function createEnquiry(req, res) {
  const e = await enquiries.createByStaff(req.user, req.body);
  await audit(req, 'enquiries.created', 'enquiries', e._id, `Enquiry ${e.number} logged (${e.source})`);
  res.status(201).json({ data: { ...e.toObject(), id: String(e._id) } });
}
export const listEnquiries = async (req, res) => res.json(await enquiries.list(req.valid.query, req.user));
export const getEnquiry = async (req, res) => res.json({ data: await enquiries.get(req.valid.params.id) });
export async function updateEnquiry(req, res) {
  const { enquiry: e, changes } = await enquiries.update(req.user, req.valid.params.id, req.body);
  if (changes.length) await audit(req, 'enquiries.updated', 'enquiries', e._id, `Enquiry ${e.number}: ${changes.map(([k]) => k).join(', ')} changed`, Object.fromEntries(changes.map(([k, from, to]) => [k, { from, to }])));
  res.json({ data: await enquiries.get(e._id) });
}
export async function addEnquiryNote(req, res) {
  const notes = await enquiries.addNote(req.user, req.valid.params.id, req.body.text);
  await audit(req, 'enquiries.note', 'enquiries', req.valid.params.id, 'Note added to enquiry');
  res.status(201).json({ data: notes });
}
export async function addFollowUp(req, res) {
  if (req.body.assignee) await enquiries.assertAssignable(req.body.assignee);
  const list = await enquiries.addFollowUp(req.user, req.valid.params.id, req.body);
  await audit(req, 'enquiries.follow_up', 'enquiries', req.valid.params.id, `Follow-up scheduled for ${req.body.dueAt.toISOString().slice(0, 10)}`);
  res.status(201).json({ data: list });
}
export async function updateFollowUp(req, res) {
  const list = await enquiries.updateFollowUp(req.user, req.valid.params.id, req.valid.params.fid, req.body);
  await audit(req, 'enquiries.follow_up_updated', 'enquiries', req.valid.params.id, `Follow-up ${req.body.done ? 'completed' : 'updated'}`);
  res.json({ data: list });
}
export async function enquiryHistory(req, res) {
  const e = await enquiries.get(req.valid.params.id);
  res.json({ data: [...e.history].reverse() });
}
export async function exportEnquiries(req, res) {
  const { csv, count } = await enquiries.exportCsv(req.valid.query, req.user);
  await securityEvent(req, 'enquiries.exported', { level: 'info', summary: `${count} enquiries exported to CSV (personal data)` });
  res.type('text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="enquiries-${new Date().toISOString().slice(0, 10)}.csv"`).send(csv);
}
export async function deleteEnquiry(req, res) {
  const e = await enquiries.remove(req.valid.params.id);
  await audit(req, 'enquiries.deleted', 'enquiries', e._id, `Enquiry ${e.number} deleted (GDPR erasure)`);
  res.status(204).end();
}

// ---------------------------------------------------------------- quotes
export const listQuotes = async (req, res) => res.json(await quotes.list(req.valid.query));
export const getQuote = async (req, res) => res.json({ data: await quotes.get(req.valid.params.id) });
export async function createQuote(req, res) {
  const q = await quotes.create(req.user, req.body);
  await audit(req, 'quotes.created', 'quotes', q._id, `Quote ${q.number} created`);
  res.status(201).json({ data: await quotes.get(q._id) });
}
export async function quoteFromEnquiry(req, res) {
  const q = await quotes.fromEnquiry(req.user, req.body.enquiry);
  await audit(req, 'quotes.created', 'quotes', q._id, `Quote ${q.number} drafted from an enquiry`);
  res.status(201).json({ data: await quotes.get(q._id) });
}
export async function updateQuote(req, res) {
  const { before, after } = await quotes.update(req.user, req.valid.params.id, req.body);
  await audit(req, 'quotes.updated', 'quotes', after._id, `Quote ${after.number} updated`, diff({ title: before.title, totals: before.totals?.totalCents, status: before.status }, { title: after.title, totals: after.totals?.totalCents, status: after.status }));
  res.json({ data: await quotes.get(after._id) });
}
export async function sendQuote(req, res) {
  const { quote: q, to } = await quotes.send(req.user, req.valid.params.id, req.body);
  await audit(req, 'quotes.sent', 'quotes', q._id, `Quote ${q.number} sent to ${to}`);
  res.json({ data: await quotes.get(q._id) });
}
export async function setQuoteStatus(req, res) {
  const q = await quotes.setStatus(req.user, req.valid.params.id, req.body.status, req.body.note);
  await audit(req, 'quotes.status', 'quotes', q._id, `Quote ${q.number} marked ${q.status}`);
  res.json({ data: await quotes.get(q._id) });
}
export async function duplicateQuote(req, res) {
  const q = await quotes.duplicate(req.user, req.valid.params.id);
  await audit(req, 'quotes.created', 'quotes', q._id, `Quote ${q.number} created as a revision`);
  res.status(201).json({ data: await quotes.get(q._id) });
}
export async function deleteQuote(req, res) {
  const q = await quotes.remove(req.valid.params.id);
  await audit(req, 'quotes.deleted', 'quotes', q._id, `Quote ${q.number} deleted`);
  res.status(204).end();
}

// ---------------------------------------------------------------- customers
export const listCustomers = async (req, res) => res.json(await customers.list(req.valid.query));
export const getCustomer = async (req, res) => res.json({ data: await customers.get(req.valid.params.id) });
export async function createCustomer(req, res) {
  const c = await customers.create(req.user, req.body);
  await audit(req, 'customers.created', 'customers', c._id, `Customer ${c.name} created`);
  res.status(201).json({ data: { ...c, id: String(c._id) } });
}
export async function updateCustomer(req, res) {
  const { before, after } = await customers.update(req.valid.params.id, req.body);
  await audit(req, 'customers.updated', 'customers', after._id, `Customer ${after.name} updated`, diff(before, after));
  res.json({ data: { ...after, id: String(after._id) } });
}
export async function addCustomerNote(req, res) {
  const notes = await customers.addNote(req.user, req.valid.params.id, req.body.text);
  res.status(201).json({ data: notes });
}
export async function deleteCustomer(req, res) {
  const c = await customers.remove(req.valid.params.id, { withEnquiries: req.valid.query?.withEnquiries });
  await securityEvent(req, 'customers.erased', { level: 'info', summary: `Customer ${c.email} deleted${req.valid.query?.withEnquiries ? ' with their enquiries' : ''} (GDPR)` });
  res.status(204).end();
}

// ---------------------------------------------------------------- orders & payments
export const listOrders = async (req, res) => res.json(await orders.list(req.valid.query));
export async function confirmOrderPricing(req, res) {
  const { order: o, before } = await orders.confirmPricing(req.user, req.valid.params.id, req.body);
  await audit(req, 'orders.priced', 'orders', o._id, `Order ${o.number}: pricing confirmed (${(o.charges.totalCents / 100).toFixed(2)} EUR)`, { total: { from: before, to: o.charges.totalCents } });
  res.json({ data: await orders.get(o._id) });
}
/** Payment link for an order: balance (default), deposit (commerce.depositPct) or full total. */
export async function orderPaymentRequest(req, res) {
  const o = await orders.get(req.valid.params.id);
  if (o.priceToBeConfirmed) throw new AppError(409, 'price_tbc', 'Confirm the order pricing before requesting payment');
  const c = await (await import('../services/settings.js')).getSetting('commerce');
  const total = o.charges?.totalCents ?? o.totals?.total ?? 0;
  const kind = req.body.kind;
  const amountCents = req.body.amountCents || (kind === 'deposit' ? Math.max(c.depositMinCents || 0, Math.round((total * (c.depositPct || 0)) / 100)) : kind === 'full' ? total : o.balanceCents);
  if (!amountCents || amountCents < 100) throw new AppError(409, 'nothing_due', 'Nothing is due on this order');
  const r = await paymentRequests.create(req.user, { order: o.id, kind, amountCents, expiresInDays: req.body.expiresInDays });
  await audit(req, 'payments.request_created', 'orders', o.id, `Payment link ${r.request.number} (${kind}, ${(amountCents / 100).toFixed(2)} EUR) sent for order ${o.number}`);
  res.status(201).json({ data: r });
}
export const getOrder = async (req, res) => res.json({ data: await orders.get(req.valid.params.id) });
export async function setOrderStatus(req, res) {
  const { order: o, from } = await orders.setStatus(req.user, req.valid.params.id, req.body);
  await audit(req, 'orders.status', 'orders', o._id, `Order ${o.number}: ${from} → ${o.status}`);
  res.json({ data: { id: String(o._id), status: o.status, nextStatuses: orders.ORDER_FLOW[o.status] } });
}
export async function addOrderNote(req, res) {
  res.status(201).json({ data: await orders.addNote(req.user, req.valid.params.id, req.body.text) });
}
export const listPayments = async (req, res) => res.json(await orders.listPayments(req.valid.query));
export const getPayment = async (req, res) => res.json({ data: await orders.getPayment(req.valid.params.id) });
export const paymentSummary = async (req, res) => res.json({ data: { ...(await orders.paymentSummary()), provider: providerInfo() } });
export async function exportPayments(req, res) {
  const { csv, count } = await orders.exportPaymentsCsv(req.valid.query);
  await securityEvent(req, 'payments.exported', { level: 'info', summary: `${count} payments exported to CSV` });
  res.type('text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="payments-${new Date().toISOString().slice(0, 10)}.csv"`).send(csv);
}
export async function verifyPayment(req, res) {
  const r = await payments.verifyPayment(req.valid.params.id);
  await audit(req, 'payments.verified', 'payments', req.valid.params.id, `Payment ${r.payment.reference} checked with the provider: ${r.payment.status}${r.changed ? ' (updated)' : ''}`);
  res.json({ data: await orders.getPayment(req.valid.params.id) });
}
export async function refundPayment(req, res) {
  const key = req.get('Idempotency-Key');
  const r = await payments.refundPayment(req.user, req.valid.params.id, req.body, key && /^[\w-]{8,80}$/.test(key) ? key : undefined);
  if (!r.duplicate) await securityEvent(req, 'payments.refunded', { level: 'warn', summary: `Refund of ${(req.body.amountCents / 100).toFixed(2)} EUR on ${r.payment.reference}: ${req.body.reason}` });
  res.status(r.duplicate ? 200 : 201).json({ data: await orders.getPayment(req.valid.params.id) });
}
export async function manualRefund(req, res) {
  const r = await payments.recordManualRefund(req.user, req.valid.params.id, req.body);
  await securityEvent(req, 'payments.refund_recorded', { level: 'warn', summary: `Manual refund of ${(req.body.amountCents / 100).toFixed(2)} EUR recorded on ${r.payment.reference}: ${req.body.reason}` });
  res.status(201).json({ data: await orders.getPayment(req.valid.params.id) });
}
export async function reconcilePayments(req, res) {
  const r = await payments.reconcile({ olderThanMinutes: 0 });
  await audit(req, 'payments.reconciled', 'payments', null, `Reconciliation: ${r.checked} checked, ${r.updated} updated`);
  res.json({ data: r });
}

// ---------------------------------------------------------------- payment requests (pay links)
export const listPaymentRequests = async (req, res) => res.json(await paymentRequests.list(req.valid.query));
export async function createPaymentRequest(req, res) {
  const r = await paymentRequests.create(req.user, req.body);
  await audit(req, 'payments.request_created', 'payments', r.request.id, `Payment link ${r.request.number} for ${r.request.reference} (${(r.request.amountCents / 100).toFixed(2)} EUR) ${req.body.send ? 'emailed to' : 'created for'} ${r.request.email}`);
  res.status(201).json({ data: r });
}
export async function resendPaymentRequest(req, res) {
  const r = await paymentRequests.resend(req.valid.params.id);
  await audit(req, 'payments.request_resent', 'payments', r.request.id, `Payment link ${r.request.number} re-sent (previous link disabled)`);
  res.json({ data: r });
}
export async function cancelPaymentRequest(req, res) {
  const r = await paymentRequests.cancel(req.valid.params.id);
  await audit(req, 'payments.request_cancelled', 'payments', r.id, `Payment link ${r.number} cancelled`);
  res.json({ data: r });
}
