// @ts-check
import { Schema, ObjectId, model, clean } from './_base.js';

/**
 * Staff-issued payment link (/pay/{token}): fixed amount and reference, emailed to the customer.
 * Only the SHA-256 hash of the token is stored.
 */
const paymentRequestSchema = clean(new Schema({
  number: { type: String, unique: true }, // PR-2026-000012
  tokenHash: { type: String, unique: true, required: true, select: false },
  reference: { type: String, required: true, maxlength: 40, index: true },
  description: { type: String, maxlength: 300 },
  amountCents: { type: Number, required: true, min: 100 },
  currency: { type: String, default: 'EUR' },
  kind: { type: String, enum: ['full', 'deposit', 'balance', 'other'], default: 'full' },
  customer: { type: ObjectId, ref: 'Customer', index: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  name: { type: String, maxlength: 120 },
  order: { type: String, index: true },
  quote: { type: ObjectId, ref: 'Quote', index: true },
  enquiry: { type: ObjectId, ref: 'Enquiry' },
  status: { type: String, enum: ['open', 'paid', 'expired', 'cancelled'], default: 'open', index: true },
  expiresAt: { type: Date, required: true, index: true },
  payment: { type: ObjectId, ref: 'Payment' },
  paidAt: Date,
  sentCount: { type: Number, default: 0 },
  lastSentAt: Date,
  createdBy: String, createdByName: String,
}, { timestamps: true }));
export const PaymentRequest = model('PaymentRequest', paymentRequestSchema);
