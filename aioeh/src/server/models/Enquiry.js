// @ts-check
import { Schema, Mixed, ObjectId, model, clean, noteSchema, EMAIL_RE } from './_base.js';
import { ENQUIRY_STATUSES, ENQUIRY_SOURCES } from '#shared/ops';

const followUpSchema = new Schema({
  dueAt: { type: Date, required: true },
  note: { type: String, maxlength: 500 },
  assignee: { type: ObjectId, ref: 'User' },
  done: { type: Boolean, default: false },
  doneAt: Date,
  doneBy: String,
  createdBy: String,
  createdAt: { type: Date, default: Date.now },
});
const historySchema = new Schema({
  at: { type: Date, default: Date.now },
  type: { type: String, enum: ['created', 'status', 'assigned', 'note', 'follow_up', 'follow_up_done', 'updated', 'quote', 'email'], required: true },
  by: String,
  byName: String,
  summary: String,
  from: Mixed,
  to: Mixed,
}, { _id: false });

/** Enquiry from the website (estimate/contact/careers forms or POST /api/enquiries) or entered by staff. */
const enquirySchema = clean(new Schema({
  number: { type: String, unique: true }, // ENQ-2026-000123
  source: { type: String, enum: ENQUIRY_SOURCES, default: 'estimate', index: true },
  formKey: { type: String, index: true },
  status: { type: String, enum: ENQUIRY_STATUSES, default: 'new', index: true },
  // structured fields
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, lowercase: true, trim: true, maxlength: 200, match: EMAIL_RE, index: true },
  phone: { type: String, maxlength: 30 },
  eventType: { type: String, maxlength: 60, index: true },
  eventLocation: { type: String, maxlength: 200 },
  eircode: { type: String, maxlength: 10 },
  eventDate: { type: Date, index: true },
  guestCount: { type: Number, min: 1, max: 20000 },
  marqueeRequirements: { type: String, maxlength: 2000 },
  additionalRequirements: { type: String, maxlength: 2000 },
  message: { type: String, maxlength: 5000 },
  /** every submitted field as entered (incl. form-specific ones such as topic, role, hasDate) */
  data: { type: Mixed, default: {} },
  // workflow
  customer: { type: ObjectId, ref: 'Customer', index: true },
  assignee: { type: ObjectId, ref: 'User', index: true },
  followUps: { type: [followUpSchema], default: [] },
  /** earliest open follow-up, denormalised for "due today / overdue" queries */
  nextFollowUpAt: { type: Date, index: true },
  notes: { type: [noteSchema], default: [] },
  history: { type: [historySchema], default: [] },
  aioReference: { type: String, maxlength: 40, index: true },
  quoteValueCents: { type: Number, min: 0 },
  consentAt: Date,
  meta: { ipHash: String, userAgent: String, referrer: String, page: String, utm: Mixed, legacyId: { type: String, index: true } },
  /** GDPR retention: MongoDB TTL index deletes the enquiry at this time */
  purgeAt: { type: Date, index: { expires: 0 } },
}, { timestamps: true }));
enquirySchema.index({ createdAt: -1 });
enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ name: 'text', email: 'text', phone: 'text', message: 'text', eventLocation: 'text', aioReference: 'text', number: 'text' });
export const Enquiry = model('Enquiry', enquirySchema);
