// @ts-check
import { Schema, Mixed, ObjectId, model, clean } from './_base.js';
import { QUOTE_STATUSES } from '#shared/ops';

const itemSchema = new Schema({
  description: { type: String, required: true, maxlength: 300 },
  qty: { type: Number, required: true, min: 0.01 },
  unitPriceCents: { type: Number, required: true, min: 0 },
  vatRate: { type: Number, default: 23, min: 0, max: 30 },
  product: { type: String, ref: 'Product' },
}, { _id: false });

/** Priced quotation for an enquiry/customer. Totals are always computed server-side (quoteTotals). */
const quoteSchema = clean(new Schema({
  number: { type: String, unique: true }, // Q-2026-000042
  enquiry: { type: ObjectId, ref: 'Enquiry', index: true },
  customer: { type: ObjectId, ref: 'Customer', index: true },
  title: { type: String, required: true, maxlength: 160 },
  status: { type: String, enum: QUOTE_STATUSES, default: 'draft', index: true },
  eventDate: String,
  validUntil: { type: String, index: true },
  items: { type: [itemSchema], default: [] },
  discountCents: { type: Number, default: 0, min: 0 },
  depositPct: { type: Number, default: 0, min: 0, max: 100 },
  totals: Mixed,
  notes: String,
  internalNotes: String,
  terms: String,
  viewToken: { type: String, select: false },
  sentAt: Date,
  respondedAt: Date,
  statusHistory: { type: [Mixed], default: [] },
  createdBy: { type: ObjectId, ref: 'User' },
  updatedBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true }));
quoteSchema.index({ createdAt: -1 });
quoteSchema.index({ number: 'text', title: 'text' });
export const Quote = model('Quote', quoteSchema);
