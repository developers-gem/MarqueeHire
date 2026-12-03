// @ts-check
import { Schema, ObjectId, model, clean, noteSchema, EMAIL_RE } from './_base.js';

/**
 * Customer record, de-duplicated by email. Created automatically from enquiries and orders, or by staff.
 * Enquiries, quotes, orders and payments reference it.
 */
const customerSchema = clean(new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 200, match: EMAIL_RE },
  phone: { type: String, maxlength: 30 },
  company: { type: String, maxlength: 120 },
  address: { line1: String, line2: String, town: String, county: String, eircode: String },
  tags: { type: [String], default: [], index: true },
  marketingConsent: { type: Boolean, default: false },
  notes: { type: String, maxlength: 4000 },
  source: { type: String, enum: ['enquiry', 'order', 'staff', 'import'], default: 'staff' },
  stats: { enquiries: { type: Number, default: 0 }, quotes: { type: Number, default: 0 }, orders: { type: Number, default: 0 }, lastActivityAt: Date },
  staffNotes: { type: [noteSchema], default: [] },
  createdBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true }));
customerSchema.index({ name: 'text', email: 'text', company: 'text', phone: 'text' });
customerSchema.index({ 'stats.lastActivityAt': -1 });
export const Customer = model('Customer', customerSchema);
