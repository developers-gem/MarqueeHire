// @ts-check
/**
 * Enquiry management: capture (website + staff), customer linking, assignment, status pipeline, follow-ups,
 * internal notes, full history timeline, CSV export and GDPR deletion.
 */
import crypto from 'node:crypto';
import { Enquiry, Form, User, Quote, nextNumber } from '../models/index.js';
import { AppError, notFound, unprocessable } from '../lib/errors.js';
import { escapeRegex, sortSpec } from '../lib/listQuery.js';
import { sendEmail } from './email.js';
import { upsertFromContact, touch } from './customers.js';
import { config } from '../config.js';

const DAY = 86400_000;
const STRUCTURED = ['name', 'email', 'phone', 'eventType', 'eventLocation', 'eircode', 'eventDate', 'guestCount', 'marqueeRequirements', 'additionalRequirements', 'message'];
const by = (user) => (user ? { by: user.id, byName: user.name } : { byName: 'Website' });
const ipHash = (ip) => (ip ? crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16) : undefined);

/** Map CMS form fields (estimate/contact/careers) onto the structured enquiry fields. */
export function mapFormValues(formKey, v) {
  return {
    name: v.name, email: v.email, phone: v.phone,
    eventType: v.eventType, eventLocation: v.venue || v.eventLocation || v.location, eircode: v.eircode,
    eventDate: v.hasDate === 'No' ? undefined : v.eventDate, guestCount: v.guests ?? v.guestCount,
    marqueeRequirements: v.marqueeRequirements, additionalRequirements: v.additionalRequirements,
    message: [formKey === 'contact' && v.topic ? `Topic: ${v.topic}` : null, formKey === 'careers' && v.role ? `Role: ${v.role}` : null, v.message].filter(Boolean).join('\n\n') || undefined,
  };
}

/** Recompute the denormalised "next follow-up due" field. */
const nextDue = (followUps) => followUps.filter((f) => !f.done).map((f) => new Date(f.dueAt)).sort((a, b) => +a - +b)[0] || null;

/**
 * Create an enquiry from a public submission (website form or POST /api/enquiries).
 * @param {Record<string, any>} fields structured fields
 * @param {{ source: string, formKey?: string, data?: any, meta?: any, retentionDays?: number, consent?: boolean }} o
 */
export async function createFromWebsite(fields, o) {
  const form = await Form.findOne({ key: o.formKey || 'estimate' }).lean();
  const customer = await upsertFromContact({ name: fields.name, email: fields.email, phone: fields.phone }, 'enquiry');
  const e = await Enquiry.create({
    ...pick(fields), number: await nextNumber('enquiry', 'ENQ'), source: o.source, formKey: o.formKey, status: 'new',
    data: o.data || pick(fields), customer: customer?._id, consentAt: o.consent ? new Date() : undefined,
    meta: o.meta ? { ipHash: ipHash(o.meta.ip), userAgent: o.meta.userAgent?.slice(0, 200), referrer: o.meta.referrer?.slice(0, 300), page: o.meta.page?.slice(0, 200), utm: o.meta.utm } : undefined,
    history: [{ type: 'created', byName: 'Website', summary: `Enquiry received via ${o.formKey ? `${o.formKey} form` : 'API'}` }],
    purgeAt: new Date(Date.now() + (o.retentionDays || form?.retentionDays || 730) * DAY),
  });
  await touch(customer?._id, 'enquiries');
  const override = config.ENQUIRY_NOTIFY_EMAIL ? config.ENQUIRY_NOTIFY_EMAIL.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const recipients = override.length ? override : (form?.notifyEmails?.length ? form.notifyEmails : []);
  if (recipients.length) {
    await sendEmail({
      to: recipients,
      template: 'enquiry-notification',
      subject: `New ${form?.name || 'website'} enquiry ${e.number} from ${e.name}`,
      data: {
        enquiryId: String(e._id),
        number: e.number,
        source: form?.name || o.formKey || o.source,
        name: e.name,
        email: e.email,
        phone: e.phone,
        eventType: e.eventType,
        eventLocation: e.eventLocation,
        eventDate: e.eventDate,
        guestCount: e.guestCount,
        marqueeRequirements: e.marqueeRequirements,
        additionalRequirements: e.additionalRequirements,
        message: e.message,
        replyTo: e.email,
        link: `${config.adminUrl}/enquiries?open=${e._id}`,
      },
    });
  }
  if (form?.autoresponder && e.email) await sendEmail({ to: e.email, template: form.autoresponder, subject: 'Thanks for getting in touch — All in One Event Hire', data: { name: e.name, number: e.number } });
  return e;
}

const pick = (f) => Object.fromEntries(STRUCTURED.filter((k) => f[k] !== undefined && f[k] !== '').map((k) => [k, k === 'eventDate' && f[k] ? new Date(f[k]) : f[k]]));

/** Staff-entered enquiry (phone call, email, walk-in). */
export async function createByStaff(user, b) {
  const customer = b.email ? await upsertFromContact({ name: b.name, email: b.email, phone: b.phone }, 'staff') : null;
  const e = await Enquiry.create({
    ...pick(b), number: await nextNumber('enquiry', 'ENQ'), source: b.source, status: 'new', data: pick(b), customer: customer?._id,
    assignee: user.id, history: [{ type: 'created', ...by(user), summary: `Enquiry logged by ${user.name} (${b.source})` }],
    purgeAt: new Date(Date.now() + 730 * DAY),
  });
  await touch(customer?._id, 'enquiries');
  return e;
}

/** Filters: status, source, eventType, assignee ("me" | "unassigned" | id), followUp (overdue|today|week), date range, text search. */
export function buildFilter(q, user) {
  const f = {};
  if (q.status) f.status = q.status;
  else if (!q.includeArchived) f.status = { $nin: ['archived', 'spam'] };
  if (q.source) f.source = q.source;
  if (q.eventType) f.eventType = q.eventType;
  if (q.assignee === 'me') f.assignee = user.id;
  else if (q.assignee === 'unassigned') f.assignee = null;
  else if (q.assignee) f.assignee = q.assignee;
  const eod = new Date(); eod.setHours(23, 59, 59, 999);
  const sod = new Date(); sod.setHours(0, 0, 0, 0);
  if (q.followUp === 'overdue') f.nextFollowUpAt = { $lt: sod };
  else if (q.followUp === 'today') f.nextFollowUpAt = { $gte: sod, $lte: eod };
  else if (q.followUp === 'due') f.nextFollowUpAt = { $lte: eod };
  else if (q.followUp === 'week') f.nextFollowUpAt = { $lte: new Date(eod.getTime() + 6 * DAY) };
  if (q.from || q.to) f.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  if (q.eventFrom || q.eventTo) f.eventDate = { ...(q.eventFrom ? { $gte: q.eventFrom } : {}), ...(q.eventTo ? { $lte: q.eventTo } : {}) };
  if (q.customer) f.customer = q.customer;
  if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); f.$or = ['number', 'name', 'email', 'phone', 'message', 'eventLocation', 'aioReference'].map((k) => ({ [k]: rx })); }
  return f;
}

const LIST_FIELDS = { number: 1, source: 1, formKey: 1, status: 1, name: 1, email: 1, phone: 1, eventType: 1, eventLocation: 1, eventDate: 1, guestCount: 1, assignee: 1, nextFollowUpAt: 1, customer: 1, aioReference: 1, quoteValueCents: 1, createdAt: 1, updatedAt: 1 };

export async function list(q, user) {
  const f = buildFilter(q, user);
  const [items, total, byStatus, due] = await Promise.all([
    Enquiry.find(f, LIST_FIELDS).sort(sortSpec(q.sort)).skip((q.page - 1) * q.limit).limit(q.limit).populate('assignee', 'name email').lean(),
    Enquiry.countDocuments(f),
    Enquiry.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Enquiry.countDocuments({ nextFollowUpAt: { $lte: new Date(new Date().setHours(23, 59, 59, 999)) } }),
  ]);
  return {
    data: items.map((e) => ({ ...e, id: String(e._id), assignee: e.assignee ? { id: String(e.assignee._id), name: e.assignee.name } : null })),
    meta: { total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)), byStatus: Object.fromEntries(byStatus.map((b) => [b._id, b.n])), followUpsDue: due },
  };
}

export async function get(id) {
  const e = await Enquiry.findById(id).populate('assignee', 'name email').populate('customer', 'name email phone company stats').populate('followUps.assignee', 'name').lean();
  if (!e) throw notFound('Enquiry');
  const quotes = await Quote.find({ enquiry: e._id }, { number: 1, title: 1, status: 1, totals: 1, createdAt: 1, sentAt: 1 }).sort({ createdAt: -1 }).lean();
  return {
    ...e, id: String(e._id),
    assignee: e.assignee ? { id: String(e.assignee._id), name: e.assignee.name, email: e.assignee.email } : null,
    customer: e.customer ? { ...e.customer, id: String(e.customer._id) } : null,
    followUps: e.followUps.map((f) => ({ ...f, id: String(f._id), assignee: f.assignee ? { id: String(f.assignee._id), name: f.assignee.name } : null })),
    quotes: quotes.map((x) => ({ ...x, id: String(x._id) })),
  };
}

async function load(id) {
  const e = await Enquiry.findById(id);
  if (!e) throw notFound('Enquiry');
  return e;
}

/** Status, assignment and detail edits — each change is recorded in the history timeline. */
export async function update(user, id, b) {
  const e = await load(id);
  const changes = [];
  if (b.status && b.status !== e.status) {
    e.history.push({ type: 'status', ...by(user), from: e.status, to: b.status, summary: `Status changed from ${e.status} to ${b.status}` });
    changes.push(['status', e.status, b.status]);
    e.status = b.status;
  }
  if (b.assignee !== undefined && String(b.assignee || '') !== String(e.assignee || '')) {
    const assignee = b.assignee ? await User.findOne({ _id: b.assignee, status: 'active' }, { name: 1, email: 1 }).lean() : null;
    if (b.assignee && !assignee) throw unprocessable('Unknown user', [{ path: 'assignee', message: 'Choose an active team member' }]);
    e.history.push({ type: 'assigned', ...by(user), from: e.assignee ? String(e.assignee) : null, to: assignee ? String(assignee._id) : null, summary: assignee ? `Assigned to ${assignee.name}` : 'Unassigned' });
    changes.push(['assignee', e.assignee, b.assignee]);
    e.assignee = assignee?._id || undefined;
    if (assignee && String(assignee._id) !== user.id) await sendEmail({ to: assignee.email, template: 'enquiry-assigned', subject: `Enquiry ${e.number} assigned to you`, data: { number: e.number, by: user.name, link: `${config.adminUrl}/enquiries?open=${e._id}` } });
  }
  const detail = ['aioReference', 'quoteValueCents', 'eventType', 'eventLocation', 'eventDate', 'guestCount', 'marqueeRequirements', 'additionalRequirements'];
  const edited = detail.filter((k) => b[k] !== undefined && JSON.stringify(b[k]) !== JSON.stringify(e[k] instanceof Date ? e[k].toISOString().slice(0, 10) : e[k]));
  for (const k of edited) { changes.push([k, e[k], b[k]]); e[k] = k === 'eventDate' && b[k] ? new Date(b[k]) : b[k] ?? undefined; }
  if (edited.length) e.history.push({ type: 'updated', ...by(user), summary: `Updated ${edited.join(', ')}` });
  await e.save();
  return { enquiry: e, changes };
}

export async function addNote(user, id, text) {
  const e = await load(id);
  e.notes.push({ text, by: user.id, byName: user.name, at: new Date() });
  e.history.push({ type: 'note', ...by(user), summary: text.length > 120 ? `${text.slice(0, 117)}…` : text });
  await e.save();
  return e.notes;
}

export async function addFollowUp(user, id, b) {
  const e = await load(id);
  e.followUps.push({ dueAt: b.dueAt, note: b.note, assignee: b.assignee || e.assignee || user.id, createdBy: user.name });
  e.nextFollowUpAt = nextDue(e.followUps);
  e.history.push({ type: 'follow_up', ...by(user), summary: `Follow-up scheduled for ${b.dueAt.toISOString().slice(0, 10)}${b.note ? `: ${b.note}` : ''}` });
  await e.save();
  return e.followUps;
}

export async function updateFollowUp(user, id, fid, b) {
  const e = await load(id);
  const f = e.followUps.id(fid);
  if (!f) throw notFound('Follow-up');
  if (b.dueAt) f.dueAt = b.dueAt;
  if (b.note !== undefined) f.note = b.note;
  if (b.done !== undefined && b.done !== f.done) {
    f.done = b.done;
    f.doneAt = b.done ? new Date() : undefined;
    f.doneBy = b.done ? user.name : undefined;
    if (b.done) e.history.push({ type: 'follow_up_done', ...by(user), summary: `Follow-up done${f.note ? `: ${f.note}` : ''}` });
  }
  e.nextFollowUpAt = nextDue(e.followUps);
  await e.save();
  return e.followUps;
}

/** Called by the quotes service when a quote is created/sent/accepted. */
export async function recordQuote(user, enquiryId, summary, patch = {}) {
  if (!enquiryId) return;
  const e = await Enquiry.findById(enquiryId);
  if (!e) return;
  if (patch.status && patch.status !== e.status) e.history.push({ type: 'status', ...by(user), from: e.status, to: patch.status, summary: `Status changed from ${e.status} to ${patch.status}` });
  Object.assign(e, patch);
  e.history.push({ type: 'quote', ...by(user), summary });
  await e.save();
}

export async function remove(id) {
  const e = await Enquiry.findByIdAndDelete(id).lean();
  if (!e) throw notFound('Enquiry');
  await Quote.updateMany({ enquiry: e._id }, { $unset: { enquiry: 1 } });
  return e;
}

// ---------------------------------------------------------------- CSV export
/** Prefix cells that a spreadsheet would treat as formulas (CSV injection) and quote as needed. */
export const csvCell = (v) => {
  const s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function exportCsv(q, user) {
  const items = await Enquiry.find(buildFilter(q, user)).sort({ createdAt: -1 }).limit(10_000).populate('assignee', 'name').lean();
  const cols = [
    ['Number', (e) => e.number], ['Received', (e) => e.createdAt], ['Source', (e) => e.source], ['Status', (e) => e.status], ['Assigned to', (e) => e.assignee?.name],
    ['Name', (e) => e.name], ['Email', (e) => e.email], ['Phone', (e) => e.phone], ['Event type', (e) => e.eventType], ['Event location', (e) => e.eventLocation], ['Eircode', (e) => e.eircode],
    ['Event date', (e) => e.eventDate?.toISOString().slice(0, 10)], ['Guests', (e) => e.guestCount], ['Marquee requirements', (e) => e.marqueeRequirements], ['Additional requirements', (e) => e.additionalRequirements],
    ['Message', (e) => e.message], ['AIO reference', (e) => e.aioReference], ['Quote value (EUR)', (e) => (e.quoteValueCents != null ? (e.quoteValueCents / 100).toFixed(2) : '')],
    ['Next follow-up', (e) => e.nextFollowUpAt?.toISOString().slice(0, 10)], ['Notes', (e) => e.notes.map((n) => `${n.byName}: ${n.text}`).join(' | ')],
  ];
  const rows = [cols.map(([h]) => h), ...items.map((e) => cols.map(([, f]) => f(e)))];
  return { count: items.length, csv: '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') };
}

export const assertAssignable = async (id) => { if (id && !(await User.exists({ _id: id, status: 'active' }))) throw new AppError(422, 'validation_failed', 'Unknown user', [{ path: 'assignee', message: 'Choose an active team member' }]); };
