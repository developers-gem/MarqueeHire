// @ts-check
import { Schema, Mixed, ObjectId, model, clean } from './_base.js';

export const PAYMENT_STATUSES = ['created', 'pending', 'succeeded', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded'];
export const PAYMENT_PURPOSES = ['reference', 'order', 'payment_request'];

const refundSchema = new Schema({
  refundRef: String, // provider refund id (or "manual-…")
  amountCents: { type: Number, min: 1, required: true },
  status: { type: String, enum: ['pending', 'succeeded', 'failed'], default: 'pending' },
  reason: { type: String, maxlength: 300 },
  manual: { type: Boolean, default: false }, // recorded by staff (refunded in the provider dashboard / by bank transfer)
  idempotencyKey: String,
  by: String, byName: String,
  at: { type: Date, default: Date.now },
  settledAt: Date,
}, { _id: true });

/**
 * One payment attempt (one hosted-payment session). Card data never reaches us: only the provider's
 * references, a status, and optionally the card brand + last 4 digits reported by the provider.
 */
const paymentSchema = clean(new Schema({
  purpose: { type: String, enum: PAYMENT_PURPOSES, default: 'reference', index: true },
  reference: { type: String, index: true }, // AIO… reference, order number or payment-request reference
  description: { type: String, maxlength: 300 },
  amountCents: { type: Number, min: 1, required: true },
  currency: { type: String, enum: ['EUR'], default: 'EUR' },
  status: { type: String, enum: PAYMENT_STATUSES, default: 'created', index: true },
  provider: { type: String, required: true },
  providerRef: { type: String, index: true }, // provider session / payment id
  redirectUrl: String,
  returnUrl: String,
  sessionExpiresAt: Date,
  payer: { name: String, email: String, phone: String, address: String, town: String, county: String, eircode: String },
  method: { brand: String, last4: { type: String, match: /^\d{4}$/ }, type: { type: String } }, // reported by the provider — never a full card number (note: `type` must be wrapped for Mongoose)
  customer: { type: ObjectId, ref: 'Customer', index: true },
  order: { type: String, index: true }, // Order _id
  paymentRequest: { type: ObjectId, ref: 'PaymentRequest', index: true },
  message: String,
  idempotencyKey: { type: String, index: true },
  viewToken: String,
  paidAt: Date,
  failedAt: Date,
  failureReason: { type: String, maxlength: 300 },
  verifiedAt: Date, // last server-side check against the provider
  refundedCents: { type: Number, default: 0 },
  refunds: { type: [refundSchema], default: [] },
  /** state changes with their source: webhook event id, server verification or staff action */
  events: { type: [Mixed], default: [] },
  flags: { type: [String], default: [] }, // e.g. amount_mismatch
}, { timestamps: true }));
paymentSchema.index({ provider: 1, providerRef: 1 }, { unique: true, partialFilterExpression: { providerRef: { $type: 'string' } } });
paymentSchema.index({ createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ 'payer.email': 1 });
export const Payment = model('Payment', paymentSchema);
