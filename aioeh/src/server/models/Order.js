// @ts-check
import { Schema, Mixed, ObjectId, model, clean, noteSchema } from './_base.js';

export const ORDER_STATUSES = ['pending_payment', 'pending_confirmation', 'confirmed', 'ready', 'out', 'returned', 'closed', 'unavailable', 'cancelled'];
export const ORDER_PAYMENT_STATUSES = ['not_required', 'unpaid', 'pending', 'deposit_paid', 'paid', 'failed', 'partially_refunded', 'refunded'];

/** Online "request to book" order. `customer` is the details snapshot at checkout; `customerId` links the Customer. */
const orderSchema = clean(new Schema({
  number: { type: String, unique: true },
  viewToken: String,
  customer: Mixed,
  customerId: { type: ObjectId, ref: 'Customer', index: true },
  address: Mixed,
  items: [Mixed], // priced lines (snapshot)
  quoteItems: { type: [Mixed], default: [] }, // price-on-request lines — priced by the office
  hireDate: { type: String, index: true }, // = hireStart (kept for older clients)
  hireStart: String,
  hireEnd: String,
  hireDays: Number,
  fulfilment: { type: String, enum: ['collection', 'delivery'], default: 'collection' },
  delivery: { line1: String, line2: String, town: String, county: String, eircode: String, siteNotes: String, contactOnDay: String },
  notes: String,
  totals: Mixed, // legacy shape { subtotalExVat, vat, total, vatRate } — see charges for the full breakdown
  charges: Mixed, // calculateCharges() output at checkout
  priceToBeConfirmed: { type: Boolean, default: false },
  enquiry: { type: ObjectId, ref: 'Enquiry' }, // created for quote lines / delivery pricing
  status: { type: String, enum: ORDER_STATUSES, default: 'pending_confirmation', index: true },
  paymentStatus: { type: String, enum: ORDER_PAYMENT_STATUSES, default: 'unpaid', index: true },
  paymentPlan: { mode: { type: String, enum: ['request', 'full', 'deposit'], default: 'request' }, amountCents: Number },
  amountPaidCents: { type: Number, default: 0 },
  amountRefundedCents: { type: Number, default: 0 },
  idempotencyKey: { type: String, index: true, sparse: true },
  mode: String,
  termsAcceptedAt: Date,
  termsVersion: String,
  staffNotes: { type: [noteSchema], default: [] },
  statusHistory: { type: [Mixed], default: [] },
}, { timestamps: true }));
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'customer.email': 1 });
export const Order = model('Order', orderSchema);

const basketSchema = clean(new Schema({ token: { type: String, unique: true }, items: { type: [Mixed], default: [] }, hireDate: String, hireEnd: String, fulfilment: { type: String, default: 'collection' }, deliveryCounty: String, orderId: String, expiresAt: { type: Date, index: { expires: 0 } } }, { timestamps: true }));
export const Basket = model('Basket', basketSchema);
