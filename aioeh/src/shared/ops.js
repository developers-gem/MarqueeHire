// @ts-check
/**
 * Operations contracts: enquiries, quotes and customers.
 * Used by the API for validation and by the admin for forms (JSON Schema via z.toJSONSchema).
 */
import { z } from './zod-config.js';
import { EIRCODE_RE, PHONE_RE } from './forms.js';

export const ENQUIRY_STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost', 'spam', 'archived'];
export const ENQUIRY_SOURCES = ['estimate', 'contact', 'careers', 'api', 'phone', 'email', 'walk-in', 'order'];
export const EVENT_TYPES = ['Wedding', 'Party / celebration', 'Corporate event', 'Festival / show', 'Long term hire', 'Other'];
export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'declined', 'expired'];

const str = (max) => z.string().trim().max(max);
const opt = (max) => str(max).optional().or(z.literal('').transform(() => undefined));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/**
 * Public enquiry submission (POST /api/enquiries).
 * The website's CMS-defined estimate form maps onto the same fields.
 */
export const enquirySubmissionSchema = z.object({
  name: str(120).min(2, 'Enter your name'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  phone: z.string().trim().regex(PHONE_RE, 'Enter a valid phone number'),
  eventType: z.enum(EVENT_TYPES).optional(),
  eventLocation: opt(200),
  eircode: z.string().trim().regex(EIRCODE_RE, 'Enter a valid Eircode').optional().or(z.literal('').transform(() => undefined)),
  eventDate: isoDate.optional().or(z.literal('').transform(() => undefined)),
  guestCount: z.coerce.number().int().min(1).max(20000).optional().or(z.literal('').transform(() => undefined)),
  marqueeRequirements: opt(2000),
  additionalRequirements: opt(2000),
  message: opt(5000),
  consent: z.literal(true, { message: 'Please agree to the privacy notice' }),
  page: opt(200),
  utm: z.record(z.string().regex(/^utm_[a-z]+$/), z.string().max(120)).optional(),
  company_website: z.string().max(200).optional(), // honeypot — bots fill it; such submissions are silently dropped
  turnstileToken: z.string().max(4000).optional(),
});

/** Staff-entered enquiry (phone/email/walk-in) — consent not required, source recorded. */
export const enquiryCreateSchema = enquirySubmissionSchema
  .omit({ consent: true, page: true, utm: true, company_website: true, turnstileToken: true })
  .extend({
    source: z.enum(ENQUIRY_SOURCES).default('phone'),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200).optional().or(z.literal('').transform(() => undefined)),
    phone: z.string().trim().regex(PHONE_RE, 'Enter a valid phone number').optional().or(z.literal('').transform(() => undefined)) });

export const enquiryUpdateSchema = z.object({
  status: z.enum(ENQUIRY_STATUSES).optional(),
  assignee: z.string().regex(/^[a-f0-9]{24}$/).nullable().optional(),
  aioReference: opt(40),
  quoteValueCents: z.coerce.number().int().min(0).max(1e9).optional(),
  eventType: z.enum(EVENT_TYPES).optional(),
  eventLocation: opt(200),
  eventDate: isoDate.optional().nullable(),
  guestCount: z.coerce.number().int().min(1).max(20000).optional().nullable(),
  marqueeRequirements: opt(2000),
  additionalRequirements: opt(2000),
}).strict();

export const noteSchema = z.object({ text: str(4000).min(1, 'Write a note') });
export const followUpSchema = z.object({
  dueAt: z.coerce.date({ message: 'Choose a date' }),
  note: opt(500),
  assignee: z.string().regex(/^[a-f0-9]{24}$/).optional(),
});
export const followUpUpdateSchema = z.object({ done: z.boolean().optional(), dueAt: z.coerce.date().optional(), note: opt(500) }).strict();

// ---------------------------------------------------------------- quotes
const cents = (title) => z.coerce.number().int().min(0).max(1e9).meta({ title, widget: 'money' });
export const quoteItemSchema = z.object({
  description: str(300).min(1, 'Describe the item').meta({ title: 'Description' }),
  qty: z.coerce.number().min(0.01).max(100000).default(1).meta({ title: 'Qty', widget: 'number' }),
  unitPriceCents: cents('Unit price ex VAT (€)'),
  vatRate: z.coerce.number().min(0).max(30).default(23).meta({ title: 'VAT %', widget: 'number' }),
  product: z.string().max(40).optional().meta({ title: 'Linked product', widget: 'refs-single', collection: 'products' }),
});
export const quoteSchema = z.object({
  enquiry: z.string().regex(/^[a-f0-9]{24}$/).optional().meta({ title: 'Enquiry', widget: 'readonly' }),
  customer: z.string().regex(/^[a-f0-9]{24}$/).optional().meta({ title: 'Customer', widget: 'readonly' }),
  title: str(160).min(1, 'Give the quote a title').meta({ title: 'Title' }),
  eventDate: isoDate.optional().or(z.literal('').transform(() => undefined)).meta({ title: 'Event date', widget: 'date' }),
  validUntil: isoDate.optional().or(z.literal('').transform(() => undefined)).meta({ title: 'Valid until', widget: 'date' }),
  items: z.array(quoteItemSchema).min(1, 'Add at least one line').max(200).meta({ title: 'Lines', widget: 'list', itemLabel: 'description' }),
  discountCents: cents('Discount ex VAT (€)').default(0),
  depositPct: z.coerce.number().min(0).max(100).default(0).meta({ title: 'Deposit %', widget: 'number' }),
  notes: opt(4000).meta({ title: 'Notes to customer', widget: 'textarea' }),
  internalNotes: opt(4000).meta({ title: 'Internal notes', widget: 'textarea' }),
  terms: opt(8000).meta({ title: 'Terms', widget: 'textarea' }),
});
export const quoteStatusSchema = z.object({ status: z.enum(QUOTE_STATUSES), note: opt(500) });

/** Server-authoritative totals (integer cents, VAT per line, discount applied pro rata before VAT). */
export function quoteTotals(items = [], discountCents = 0, depositPct = 0) {
  const lines = items.map((i) => ({ net: Math.round(Number(i.qty || 0) * Number(i.unitPriceCents || 0)), rate: Number(i.vatRate ?? 23) }));
  const subtotal = lines.reduce((s, l) => s + l.net, 0);
  const discount = Math.min(Math.max(0, Math.round(discountCents || 0)), subtotal);
  const factor = subtotal ? (subtotal - discount) / subtotal : 0;
  const vatByRate = {};
  for (const l of lines) vatByRate[l.rate] = (vatByRate[l.rate] || 0) + Math.round((l.net * factor * l.rate) / 100);
  const vat = Object.values(vatByRate).reduce((s, v) => s + v, 0);
  const net = subtotal - discount;
  const total = net + vat;
  return { subtotalCents: subtotal, discountCents: discount, netCents: net, vatCents: vat, vatByRate, totalCents: total, depositCents: Math.round((total * (depositPct || 0)) / 100), currency: 'EUR' };
}

// ---------------------------------------------------------------- customers
export const customerSchema = z.object({
  name: str(120).min(2, 'Enter a name').meta({ title: 'Name' }),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200).meta({ title: 'Email', widget: 'text' }),
  phone: z.string().trim().regex(PHONE_RE, 'Enter a valid phone number').optional().or(z.literal('').transform(() => undefined)).meta({ title: 'Phone', widget: 'text' }),
  company: opt(120).meta({ title: 'Company' }),
  address: z.object({ line1: opt(120), line2: opt(120), town: opt(80), county: opt(40), eircode: z.string().trim().regex(EIRCODE_RE, 'Enter a valid Eircode').optional().or(z.literal('').transform(() => undefined)) }).default({}).meta({ title: 'Address' }),
  tags: z.array(str(40)).max(20).default([]).meta({ title: 'Tags', widget: 'stringList' }),
  marketingConsent: z.boolean().default(false).meta({ title: 'Agreed to marketing emails', widget: 'toggle' }),
  notes: opt(4000).meta({ title: 'Notes', widget: 'textarea' }),
});
