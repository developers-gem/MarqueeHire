// @ts-check
/** Customers: de-duplicated by email, created automatically from enquiries/orders or by staff. */
import { Customer, Enquiry, Quote, Order, Payment } from '../models/index.js';
import { AppError, notFound, unprocessable } from '../lib/errors.js';
import { paginate, searchFilter } from '../lib/listQuery.js';

/**
 * Find-or-create by email. Existing records are only *filled in* (never overwritten) so staff edits are kept.
 * @param {{ name: string, email: string, phone?: string, company?: string, address?: any, marketingConsent?: boolean }} c
 * @param {'enquiry'|'order'|'staff'|'import'} source
 */
export async function upsertFromContact(c, source) {
  if (!c?.email) return null;
  const email = String(c.email).toLowerCase().trim();
  const existing = await Customer.findOne({ email });
  if (!existing) {
    try {
      return await Customer.create({ name: c.name || email, email, phone: c.phone, company: c.company, address: c.address, marketingConsent: Boolean(c.marketingConsent), source });
    } catch (e) {
      if (e.code === 11000) return Customer.findOne({ email }); // concurrent create
      throw e;
    }
  }
  let dirty = false;
  for (const k of ['phone', 'company']) if (!existing[k] && c[k]) { existing[k] = c[k]; dirty = true; }
  if (!existing.address?.line1 && c.address?.line1) { existing.address = c.address; dirty = true; }
  if (c.marketingConsent && !existing.marketingConsent) { existing.marketingConsent = true; dirty = true; }
  if (dirty) await existing.save();
  return existing;
}

/** @param {any} id @param {'enquiries'|'quotes'|'orders'} counter */
export const touch = (id, counter) => id && Customer.updateOne({ _id: id }, { $inc: { [`stats.${counter}`]: 1 }, $set: { 'stats.lastActivityAt': new Date() } });

export async function list(q) {
  const filter = { ...searchFilter(q.q, ['name', 'email', 'phone', 'company']), ...(q.tag ? { tags: q.tag } : {}), ...(q.source ? { source: q.source } : {}) };
  return paginate(Customer, { filter, sort: q.sort, page: q.page, limit: q.limit });
}

export async function get(id) {
  const c = await Customer.findById(id).lean();
  if (!c) throw notFound('Customer');
  const [enquiries, quotes, orders, payments] = await Promise.all([
    Enquiry.find({ customer: c._id }, { number: 1, status: 1, eventType: 1, eventDate: 1, createdAt: 1, source: 1 }).sort({ createdAt: -1 }).limit(100).lean(),
    Quote.find({ customer: c._id }, { number: 1, title: 1, status: 1, 'totals.totalCents': 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(100).lean(),
    Order.find({ $or: [{ customerId: c._id }, { 'customer.email': c.email }] }, { number: 1, status: 1, hireDate: 1, 'totals.total': 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(100).lean(),
    Payment.find({ $or: [{ customer: c._id }, { 'payer.email': c.email }] }, { reference: 1, amountCents: 1, status: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  const id_ = (x) => ({ ...x, id: String(x._id) });
  return { ...c, id: String(c._id), enquiries: enquiries.map(id_), quotes: quotes.map(id_), orders: orders.map(id_), payments: payments.map(id_) };
}

export async function create(user, data) {
  if (await Customer.exists({ email: data.email })) throw unprocessable('Email in use', [{ path: 'email', message: 'A customer with this email already exists' }]);
  return (await Customer.create({ ...data, source: 'staff', createdBy: user.id })).toObject();
}

export async function update(id, data) {
  const before = await Customer.findById(id).lean();
  if (!before) throw notFound('Customer');
  if (data.email !== before.email && (await Customer.exists({ email: data.email, _id: { $ne: before._id } }))) throw unprocessable('Email in use', [{ path: 'email', message: 'Another customer has this email' }]);
  const after = await Customer.findByIdAndUpdate(id, { $set: data }, { returnDocument: 'after', runValidators: true }).lean();
  return { before, after };
}

export async function addNote(user, id, text) {
  const c = await Customer.findByIdAndUpdate(id, { $push: { staffNotes: { text, by: user.id, byName: user.name, at: new Date() } } }, { returnDocument: 'after' }).lean();
  if (!c) throw notFound('Customer');
  return c.staffNotes;
}

/**
 * GDPR erasure. Refuses while orders exist (financial records must be kept); `withEnquiries` also deletes the
 * customer's enquiries and draft quotes, otherwise they are unlinked.
 */
export async function remove(id, { withEnquiries = false } = {}) {
  const c = await Customer.findById(id).lean();
  if (!c) throw notFound('Customer');
  if (await Order.exists({ $or: [{ customerId: c._id }, { 'customer.email': c.email }] })) throw new AppError(409, 'has_orders', 'This customer has orders, which must be kept for accounting. Anonymise instead of deleting.');
  if (withEnquiries) {
    await Enquiry.deleteMany({ customer: c._id });
    await Quote.deleteMany({ customer: c._id, status: { $in: ['draft', 'expired', 'declined'] } });
  } else await Enquiry.updateMany({ customer: c._id }, { $unset: { customer: 1 } });
  await Quote.updateMany({ customer: c._id }, { $unset: { customer: 1 } });
  await Customer.deleteOne({ _id: c._id });
  return c;
}
