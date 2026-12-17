// @ts-check
/**
 * Basket & checkout. Business rules (client-approved model, docs/plan/04 §J.3):
 *  - every online order is a booking REQUEST that the office confirms (stock is not auto-bookable);
 *  - priced products go into the order; price-on-request products go on a quote request in the same basket;
 *  - prices, quantities, dates and charges are always recomputed on the server (client totals are never trusted);
 *  - payment at checkout happens only if the client enables full/deposit payment AND the whole price is known.
 */
import crypto from 'node:crypto';
import { z } from 'zod';
import { Basket, Order, Product, Enquiry, nextNumber } from '../models/index.js';
import { AppError, notFound, unprocessable, zodDetails } from '../lib/errors.js';
import { incVat, formatEUR } from '#shared/money';
import { checkoutSchema } from '#shared/schemas';
import { productMode, calculateCharges, validateHireDates, PRICING_UNITS } from '#shared/hire';
import { withMedia } from './media.js';
import { sendEmail } from './email.js';
import { getSetting } from './settings.js';
import { config, parseEmailList } from '../config.js';
import { upsertFromContact, touch } from './customers.js';
import { createPayment } from './payments/index.js';

const BASKET_TTL_DAYS = 14;
const MAX_LINES = 60;

export const newBasket = () => Basket.create({ token: crypto.randomBytes(24).toString('base64url'), items: [], fulfilment: 'collection', expiresAt: new Date(Date.now() + BASKET_TTL_DAYS * 86400_000) });
export const findBasket = (token) => (token ? Basket.findOne({ token: String(token), expiresAt: { $gt: new Date() }, orderId: null }) : null);

/** Quantity rules for one product; returns an error message or null. */
function qtyProblem(p, qty) {
  if (qty < (p.minQty || 1)) return `The minimum quantity for ${p.name} is ${p.minQty}`;
  if (p.maxQty && qty > p.maxQty) return `For more than ${p.maxQty} × ${p.name} please contact us`;
  return null;
}

/** Public basket view: lines re-priced from the catalogue + charges. */
export async function viewBasket(b) {
  const c = await getSetting('commerce');
  const rate = c.vatRate ?? 23;
  const ids = (b?.items || []).map((i) => i.productId);
  const products = ids.length ? await Product.find({ _id: { $in: ids }, status: 'published' }).lean() : [];
  return withMedia((R) => {
    const notices = [];
    const lines = [];
    for (const it of b?.items || []) {
      const p = products.find((x) => x._id === it.productId);
      const mode = p ? productMode(p) : 'unavailable';
      if (!p || mode === 'unavailable') { notices.push(`${p?.name || 'An item'} is no longer available and was removed from your basket.`); continue; }
      const unit = p.pricingUnit || 'item';
      lines.push({
        id: it.id, productId: p._id, slug: p.slug, name: p.name, sku: p.sku, href: `/product/${p.slug}/`, image: R(p.image, p.name), kind: p.kind,
        mode, qty: it.qty, minQty: p.minQty || 1, maxQty: p.maxQty || null, caseSize: p.caseSize,
        pricingUnit: unit, pricingUnitLabel: PRICING_UNITS[unit].label, availability: p.availability || 'available',
        unitPriceExVatCents: mode === 'order' ? p.priceExVatCents : null, unitPriceIncVatCents: mode === 'order' ? incVat(p.priceExVatCents, rate) : null,
        problem: qtyProblem(p, it.qty),
      });
    }
    const charges = calculateCharges({ lines: lines.map((l) => ({ ...l, unitPriceExVatCents: l.unitPriceExVatCents || 0 })), hireStart: b?.hireDate || null, hireEnd: b?.hireEnd || null, fulfilment: b?.fulfilment || 'collection', county: b?.deliveryCounty || null, commerce: c });
    let i = 0;
    for (const l of lines) l.lineTotalExVatCents = l.mode === 'order' ? charges.lineTotalsExVatCents[i++] : null;
    const orderLines = lines.filter((l) => l.mode === 'order');
    return {
      items: lines, orderItems: orderLines, quoteItems: lines.filter((l) => l.mode === 'quote'),
      count: lines.reduce((s, l) => s + l.qty, 0), notices,
      hireDate: b?.hireDate || null, hireStart: b?.hireDate || null, hireEnd: charges.hireEnd, hireDays: charges.hireDays,
      fulfilment: b?.fulfilment || 'collection', deliveryCounty: b?.deliveryCounty || null,
      charges,
      // legacy totals shape (Phase 2 clients)
      totals: { subtotalExVat: charges.subtotalExVatCents, vat: charges.vatCents, total: charges.totalCents, vatRate: rate, currency: 'EUR' },
    };
  });
}

const AddItem = z.object({ productId: z.string().min(1).max(60), qty: z.coerce.number().int().min(1).max(9999) });
export async function addItem(b, body) {
  const r = AddItem.safeParse(body);
  if (!r.success) throw unprocessable('Invalid item', zodDetails(r.error));
  const p = await Product.findOne({ _id: r.data.productId, status: 'published' }).lean();
  if (!p) throw notFound('Product');
  const mode = productMode(p);
  if (mode === 'unavailable') throw new AppError(409, 'unavailable', `${p.name} is currently unavailable`);
  const items = [...b.items];
  const existing = items.find((i) => i.productId === p._id);
  const qty = Math.min(9999, (existing?.qty || 0) + r.data.qty);
  const problem = qtyProblem(p, qty);
  if (problem) throw unprocessable(problem, [{ path: 'qty', message: problem }]);
  if (existing) existing.qty = qty;
  else {
    if (items.length >= MAX_LINES) throw new AppError(409, 'basket_full', 'Your basket is full — please send us an enquiry for large orders');
    items.push({ id: crypto.randomUUID().slice(0, 8), productId: p._id, qty });
  }
  b.items = items;
  b.markModified('items');
  await b.save();
  return viewBasket(b);
}

export async function updateItem(b, itemId, body) {
  const qty = z.coerce.number().int().min(0).max(9999).safeParse(body?.qty);
  if (!qty.success) throw unprocessable('Invalid quantity', [{ path: 'qty', message: 'Enter a quantity' }]);
  const it = b.items.find((i) => i.id === itemId);
  if (!it) throw notFound('Basket item');
  if (qty.data > 0) {
    const p = await Product.findById(it.productId).lean();
    const problem = p && qtyProblem(p, qty.data);
    if (problem) throw unprocessable(problem, [{ path: 'qty', message: problem }]);
  }
  b.items = qty.data === 0 ? b.items.filter((i) => i.id !== itemId) : b.items.map((i) => (i.id === itemId ? { ...i, qty: qty.data } : i));
  b.markModified('items');
  await b.save();
  return viewBasket(b);
}

export async function removeItem(b, itemId) {
  b.items = b.items.filter((i) => i.id !== itemId);
  b.markModified('items');
  await b.save();
  return viewBasket(b);
}

const Hire = z.object({
  hireStart: z.string().optional(), hireDate: z.string().optional(), // hireDate = legacy alias of hireStart
  hireEnd: z.string().optional().nullable().or(z.literal('')),
  fulfilment: z.enum(['collection', 'delivery']).default('collection'),
  county: z.string().max(30).optional().nullable().or(z.literal('')),
});
export async function setHire(b, body) {
  const r = Hire.safeParse(body);
  if (!r.success) throw unprocessable('Invalid hire details', zodDetails(r.error));
  const c = await getSetting('commerce');
  const hireStart = r.data.hireStart || r.data.hireDate;
  const hireEnd = r.data.hireEnd || null;
  const errors = validateHireDates({ hireStart, hireEnd }, c);
  if (r.data.fulfilment === 'delivery' && !c.deliveryEnabled) errors.fulfilment = 'Delivery is not available — please choose collection';
  if (Object.keys(errors).length) {
    const details = Object.entries(errors).map(([path, message]) => ({ path: path === 'hireStart' && r.data.hireDate && !r.data.hireStart ? 'hireDate' : path, message }));
    throw unprocessable(details[0].message, details);
  }
  b.hireDate = hireStart;
  b.hireEnd = hireEnd || undefined;
  b.fulfilment = r.data.fulfilment;
  b.deliveryCounty = r.data.fulfilment === 'delivery' ? r.data.county || undefined : undefined;
  await b.save();
  return viewBasket(b);
}

/**
 * Submit the order. Returns where the customer goes next:
 *   { next: 'confirmation' } — booking request received (the office confirms, then sends a payment link), or
 *   { next: 'payment', redirectUrl } — hosted payment page (only when full/deposit payment is enabled and the price is final).
 */
export async function checkout(b, body, { idempotencyKey } = {}) {
  if (idempotencyKey) {
    const done = await Order.findOne({ idempotencyKey: `co:${idempotencyKey}` }).lean();
    if (done) return { orderNumber: done.number, orderId: String(done._id), viewToken: done.viewToken, next: 'confirmation', duplicate: true };
  }
  const view = await viewBasket(b);
  if (!view.items.length) throw new AppError(409, 'empty_basket', 'Your basket is empty');
  const c = await getSetting('commerce');
  const dateErrors = validateHireDates({ hireStart: b.hireDate, hireEnd: b.hireEnd }, c);
  if (Object.keys(dateErrors).length) throw unprocessable(Object.values(dateErrors)[0], Object.entries(dateErrors).map(([path, message]) => ({ path: path === 'hireStart' ? 'hireDate' : path, message })));
  const lineProblem = view.items.find((l) => l.problem);
  if (lineProblem) throw unprocessable(lineProblem.problem, [{ path: `items.${lineProblem.id}.qty`, message: lineProblem.problem }]);
  if (view.charges.errors.length) throw unprocessable(view.charges.errors[0].message, view.charges.errors);
  const r = checkoutSchema.safeParse(body);
  if (!r.success) throw unprocessable('Please check the highlighted fields', zodDetails(r.error));
  const d = r.data;

  const address = { line1: d.address1, line2: d.address2 || null, town: d.town, county: d.county, eircode: d.eircode.toUpperCase() };
  const delivery = view.fulfilment === 'delivery'
    ? (d.deliverySameAsBilling !== false
      ? { ...address, siteNotes: d.siteNotes || undefined, contactOnDay: d.contactOnDay || undefined }
      : { line1: d.deliveryAddress1, line2: d.deliveryAddress2 || undefined, town: d.deliveryTown, county: d.deliveryCounty, eircode: d.deliveryEircode?.toUpperCase() || undefined, siteNotes: d.siteNotes || undefined, contactOnDay: d.contactOnDay || undefined })
    : undefined;
  // delivery fee depends on the delivery county — recompute with the final address
  const finalView = delivery?.county && delivery.county !== view.deliveryCounty ? await viewBasket(Object.assign(b, { deliveryCounty: delivery.county })) : view;
  const charges = finalView.charges;

  const customer = await upsertFromContact({ name: `${d.firstName} ${d.lastName}`.trim(), email: d.email, phone: d.phone, company: d.company || undefined, address, marketingConsent: !!d.marketing }, 'order');
  const plan = charges.payment;
  const payNow = plan.mode !== 'request' && plan.amountCents > 0;
  const number = await nextNumber('order', 'AIO-W');
  const strip = ({ image, href, problem, ...l }) => l;
  const order = await Order.create({
    number, viewToken: crypto.randomBytes(16).toString('base64url'), idempotencyKey: idempotencyKey ? `co:${idempotencyKey}` : undefined,
    customer: { firstName: d.firstName, lastName: d.lastName, company: d.company || null, email: d.email, phone: d.phone, marketing: !!d.marketing },
    customerId: customer?._id, address, delivery,
    items: finalView.orderItems.map(strip), quoteItems: finalView.quoteItems.map(strip),
    hireDate: b.hireDate, hireStart: b.hireDate, hireEnd: charges.hireEnd, hireDays: charges.hireDays, fulfilment: finalView.fulfilment, notes: d.notes || null,
    totals: finalView.totals, charges, priceToBeConfirmed: charges.priceToBeConfirmed,
    status: payNow ? 'pending_payment' : 'pending_confirmation', paymentStatus: payNow ? 'pending' : 'unpaid', paymentPlan: { mode: plan.mode, amountCents: plan.amountCents },
    mode: plan.mode, termsAcceptedAt: new Date(), termsVersion: 'site-terms',
    statusHistory: [{ status: payNow ? 'pending_payment' : 'pending_confirmation', at: new Date(), by: 'customer' }],
  });

  // anything the office has to price (quote-only items, delivery) becomes an enquiry in the sales pipeline
  if (charges.priceToBeConfirmed) {
    const parts = [
      finalView.quoteItems.length ? `Price on request: ${finalView.quoteItems.map((q) => `${q.qty} × ${q.name}`).join(', ')}` : null,
      charges.delivery.status === 'tbc' ? `Delivery to ${delivery?.town || ''}${delivery?.county ? `, Co. ${delivery.county}` : ''} needs pricing` : null,
    ].filter(Boolean);
    const enq = await Enquiry.create({
      number: await nextNumber('enquiry', 'ENQ'), source: 'order', status: 'new', name: `${d.firstName} ${d.lastName}`.trim(), email: d.email, phone: d.phone,
      eventDate: new Date(`${b.hireDate}T12:00:00Z`), eventLocation: delivery ? [delivery.town, delivery.county && `Co. ${delivery.county}`].filter(Boolean).join(', ') : undefined,
      additionalRequirements: parts.join('\n').slice(0, 2000), message: d.notes || undefined, customer: customer?._id, aioReference: number,
      data: { order: number, quoteItems: finalView.quoteItems.map((q) => ({ name: q.name, sku: q.sku, qty: q.qty })) },
      history: [{ type: 'created', byName: 'Website', summary: `Created from online order ${number} (${parts.length} item(s) to price)` }],
      purgeAt: new Date(Date.now() + 730 * 86400_000),
    });
    await Order.updateOne({ _id: order._id }, { $set: { enquiry: enq._id } });
    await touch(customer?._id, 'enquiries');
  }

  b.orderId = String(order._id);
  await b.save();
  await touch(customer?._id, 'orders');
  const override = parseEmailList(config.ORDER_NOTIFY_EMAIL);
  const office = override.length ? override : ((await getSetting('site')).email || 'info@allinoneeventhire.ie');
  await sendEmail({ to: office, template: 'order-notification', subject: `New online order ${number} for ${b.hireDate}${charges.priceToBeConfirmed ? ' (needs pricing)' : ''}`, data: { orderId: String(order._id) } });

  if (payNow) {
    const pay = await createPayment({
      purpose: 'order', amountCents: plan.amountCents, reference: number, description: `${plan.mode === 'deposit' ? 'Deposit' : 'Payment'} for order ${number}`,
      payer: { name: `${d.firstName} ${d.lastName}`.trim(), email: d.email, phone: d.phone, ...address, address: address.line1 },
      customer: customer?._id, order: String(order._id), idempotencyKey: `order:${order._id}`, returnPath: '/pay-online/confirmation/',
    });
    return { orderNumber: number, orderId: String(order._id), viewToken: order.viewToken, next: 'payment', redirectUrl: pay.redirectUrl, amountCents: plan.amountCents };
  }
  await sendEmail({ to: d.email, template: 'order-received', subject: `Order ${number} received — we’ll confirm availability`, data: { orderId: String(order._id) } });
  return { orderNumber: number, orderId: String(order._id), viewToken: order.viewToken, next: 'confirmation' };
}

/** Customer can retry a failed/abandoned checkout payment for an order that is still awaiting payment. */
export async function retryOrderPayment(number, token) {
  const o = await Order.findOne({ number: String(number), viewToken: String(token) }).lean();
  if (!o) throw notFound('Order');
  if (o.status !== 'pending_payment' || !(o.paymentPlan?.amountCents > 0)) throw new AppError(409, 'not_payable', 'This order is not awaiting payment');
  return createPayment({
    purpose: 'order', amountCents: o.paymentPlan.amountCents, reference: o.number, description: `${o.paymentPlan.mode === 'deposit' ? 'Deposit' : 'Payment'} for order ${o.number}`,
    payer: { name: `${o.customer.firstName} ${o.customer.lastName}`.trim(), email: o.customer.email, phone: o.customer.phone }, customer: o.customerId, order: String(o._id),
    idempotencyKey: `order:${o._id}:retry:${Date.now()}`, returnPath: '/pay-online/confirmation/',
  });
}

export async function getOrderForCustomer(number, token) {
  const o = await Order.findOne({ number: String(number), viewToken: String(token) }).lean();
  if (!o) throw notFound('Order');
  return {
    number: o.number, status: o.status, paymentStatus: o.paymentStatus, paymentPlan: o.paymentPlan, amountPaidCents: o.amountPaidCents || 0,
    hireDate: o.hireStart || o.hireDate, hireStart: o.hireStart || o.hireDate, hireEnd: o.hireEnd, hireDays: o.hireDays, fulfilment: o.fulfilment,
    items: o.items, quoteItems: o.quoteItems || [], totals: o.totals, charges: o.charges, priceToBeConfirmed: o.priceToBeConfirmed,
    customer: { firstName: o.customer.firstName, email: o.customer.email }, createdAt: o.createdAt,
    canRetryPayment: o.status === 'pending_payment', totalLabel: formatEUR(o.charges?.totalCents ?? o.totals?.total ?? 0),
  };
}




