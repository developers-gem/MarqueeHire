// @ts-check
/** Quotes: priced proposals linked to an enquiry/customer, with server-side totals and a send/accept workflow. */
import crypto from 'node:crypto';
import { Quote, Enquiry, Customer, nextNumber } from '../models/index.js';
import { AppError, notFound } from '../lib/errors.js';
import { quoteTotals } from '#shared/ops';
import { formatEUR } from '#shared/money';
import { sortSpec, escapeRegex } from '../lib/listQuery.js';
import { sendEmail } from './email.js';
import { touch } from './customers.js';
import { recordQuote } from './enquiries.js';

const LOCKED = ['accepted', 'declined'];
const FLOW = { draft: ['sent'], sent: ['accepted', 'declined', 'expired', 'draft'], expired: ['sent', 'draft'], accepted: [], declined: ['draft'] };
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10);

/** Sent quotes past their validity date become "expired" (evaluated lazily on read). */
const expireStale = () => Quote.updateMany({ status: 'sent', validUntil: { $lt: today() } }, { $set: { status: 'expired' }, $push: { statusHistory: { status: 'expired', from: 'sent', at: new Date(), by: 'system' } } });

export async function list(q) {
  await expireStale();
  const f = {};
  if (q.status) f.status = q.status;
  if (q.enquiry) f.enquiry = q.enquiry;
  if (q.customer) f.customer = q.customer;
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); f.$or = [{ number: rx }, { title: rx }]; }
  const [items, total] = await Promise.all([
    Quote.find(f, { items: 0, terms: 0, internalNotes: 0 }).sort(sortSpec(q.sort)).skip((q.page - 1) * q.limit).limit(q.limit).populate('customer', 'name email').populate('enquiry', 'number name').lean(),
    Quote.countDocuments(f),
  ]);
  return { data: items.map(view), meta: { total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)) } };
}
const view = (x) => ({ ...x, id: String(x._id), customer: x.customer?._id ? { id: String(x.customer._id), name: x.customer.name, email: x.customer.email } : x.customer ? String(x.customer) : null, enquiry: x.enquiry?._id ? { id: String(x.enquiry._id), number: x.enquiry.number, name: x.enquiry.name } : x.enquiry ? String(x.enquiry) : null, viewToken: undefined, nextStatuses: FLOW[x.status] || [] });

export async function get(id) {
  await expireStale();
  const x = await Quote.findById(id).populate('customer', 'name email phone company').populate('enquiry', 'number name status').lean();
  if (!x) throw notFound('Quote');
  return view(x);
}

async function resolveParties(b) {
  let customer = b.customer;
  if (b.enquiry) {
    const e = await Enquiry.findById(b.enquiry, { customer: 1 }).lean();
    if (!e) throw new AppError(422, 'validation_failed', 'Unknown enquiry', [{ path: 'enquiry', message: 'Enquiry not found' }]);
    customer ||= e.customer ? String(e.customer) : undefined;
  }
  if (customer && !(await Customer.exists({ _id: customer }))) throw new AppError(422, 'validation_failed', 'Unknown customer', [{ path: 'customer', message: 'Customer not found' }]);
  return { enquiry: b.enquiry, customer };
}

export async function create(user, b) {
  const parties = await resolveParties(b);
  const q = await Quote.create({
    ...b, ...parties, number: await nextNumber('quote', 'Q'), status: 'draft', validUntil: b.validUntil || addDays(30),
    totals: quoteTotals(b.items, b.discountCents, b.depositPct), viewToken: crypto.randomBytes(16).toString('base64url'),
    statusHistory: [{ status: 'draft', at: new Date(), by: user.name }], createdBy: user.id, updatedBy: user.id,
  });
  await touch(q.customer, 'quotes');
  await recordQuote(user, q.enquiry, `Quote ${q.number} created (${formatEUR(q.totals.totalCents)})`);
  return q.toObject();
}

/** Prefilled draft from an enquiry (title, customer, event date, one line per stated requirement). */
export async function fromEnquiry(user, enquiryId) {
  const e = await Enquiry.findById(enquiryId).lean();
  if (!e) throw notFound('Enquiry');
  const items = [e.marqueeRequirements && { description: `Marquee: ${e.marqueeRequirements}`.slice(0, 300), qty: 1, unitPriceCents: 0, vatRate: 23 }, e.additionalRequirements && { description: `Extras: ${e.additionalRequirements}`.slice(0, 300), qty: 1, unitPriceCents: 0, vatRate: 23 }].filter(Boolean);
  return create(user, {
    enquiry: String(e._id), customer: e.customer ? String(e.customer) : undefined,
    title: `${e.eventType || 'Event'}${e.guestCount ? ` for ${e.guestCount} guests` : ''}${e.eventLocation ? ` — ${e.eventLocation}` : ''}`.slice(0, 160),
    eventDate: e.eventDate ? e.eventDate.toISOString().slice(0, 10) : undefined,
    items: items.length ? items : [{ description: 'Marquee hire', qty: 1, unitPriceCents: 0, vatRate: 23 }], discountCents: 0, depositPct: 0,
  });
}

export async function update(user, id, b) {
  const before = await Quote.findById(id).lean();
  if (!before) throw notFound('Quote');
  if (LOCKED.includes(before.status)) throw new AppError(409, 'locked', `An ${before.status} quote cannot be edited — duplicate it instead`);
  const parties = await resolveParties({ enquiry: b.enquiry || before.enquiry && String(before.enquiry), customer: b.customer || before.customer && String(before.customer) });
  const totals = quoteTotals(b.items, b.discountCents, b.depositPct);
  // editing a sent quote puts it back to draft so the customer is never sent a silently changed price
  const status = before.status === 'sent' || before.status === 'expired' ? 'draft' : before.status;
  const after = await Quote.findByIdAndUpdate(id, { $set: { ...b, ...parties, totals, status, updatedBy: user.id }, ...(status !== before.status ? { $push: { statusHistory: { status, from: before.status, at: new Date(), by: user.name, note: 'Edited' } } } : {}) }, { returnDocument: 'after', runValidators: true }).lean();
  return { before, after };
}

export async function send(user, id, { message } = {}) {
  const q = await Quote.findById(id).select('+viewToken').populate('customer', 'name email');
  if (!q) throw notFound('Quote');
  if (!['draft', 'sent', 'expired'].includes(q.status)) throw new AppError(409, 'invalid_transition', `A ${q.status} quote cannot be sent`);
  const to = /** @type {any} */ (q.customer)?.email || (q.enquiry ? (await Enquiry.findById(q.enquiry, { email: 1 }).lean())?.email : null);
  if (!to) throw new AppError(422, 'no_recipient', 'Link the quote to a customer or enquiry with an email address first');
  if (!q.items.length || q.totals.totalCents <= 0) throw new AppError(422, 'empty_quote', 'Add priced lines before sending');
  if (q.validUntil && q.validUntil < today()) q.validUntil = addDays(30);
  const from = q.status;
  q.status = 'sent';
  q.sentAt = new Date();
  q.statusHistory.push({ status: 'sent', from, at: new Date(), by: user.name, note: message });
  await q.save();
  await sendEmail({ to, template: 'quote', subject: `Your quote ${q.number} from All in One Event Hire`, data: { number: q.number, title: q.title, total: formatEUR(q.totals.totalCents), validUntil: q.validUntil, message, items: q.items } });
  const e = q.enquiry ? await Enquiry.findById(q.enquiry, { status: 1 }).lean() : null;
  await recordQuote(user, q.enquiry, `Quote ${q.number} sent to ${to} (${formatEUR(q.totals.totalCents)})`, { quoteValueCents: q.totals.totalCents, ...(e && ['new', 'contacted'].includes(e.status) ? { status: 'quoted' } : {}) });
  return { quote: q.toObject(), to };
}

export async function setStatus(user, id, status, note) {
  const q = await Quote.findById(id);
  if (!q) throw notFound('Quote');
  if (!(FLOW[q.status] || []).includes(status)) throw new AppError(409, 'invalid_transition', `A ${q.status} quote cannot be marked ${status}`);
  if (status === 'sent') throw new AppError(409, 'invalid_transition', 'Use “send” to send a quote');
  const from = q.status;
  q.status = status;
  q.respondedAt = ['accepted', 'declined'].includes(status) ? new Date() : q.respondedAt;
  q.statusHistory.push({ status, from, at: new Date(), by: user.name, note });
  await q.save();
  if (status === 'accepted') await recordQuote(user, q.enquiry, `Quote ${q.number} accepted`, { status: 'won', quoteValueCents: q.totals.totalCents });
  else if (status === 'declined') await recordQuote(user, q.enquiry, `Quote ${q.number} declined${note ? `: ${note}` : ''}`);
  return q.toObject();
}

export async function duplicate(user, id) {
  const q = await Quote.findById(id).lean();
  if (!q) throw notFound('Quote');
  const { _id, number, status, sentAt, respondedAt, statusHistory, createdAt, updatedAt, viewToken, ...rest } = q;
  return create(user, { ...rest, enquiry: rest.enquiry && String(rest.enquiry), customer: rest.customer && String(rest.customer), title: `${q.title} (revised)`.slice(0, 160), validUntil: undefined });
}

export async function remove(id) {
  const q = await Quote.findById(id).lean();
  if (!q) throw notFound('Quote');
  if (!['draft', 'declined', 'expired'].includes(q.status)) throw new AppError(409, 'locked', 'Only draft, declined or expired quotes can be deleted');
  await Quote.deleteOne({ _id: q._id });
  return q;
}
