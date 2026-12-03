// @ts-check
import { z } from 'zod';
import { Menu, Form, Page, Product, ProductCategory, BlogPost, Gallery, TeamMember, CaseStudy, FAQ, Enquiry, Order, Payment, Media, AuditLog, Testimonial, Service, Customer, Quote } from '../models/index.js';
import { notFound, unprocessable, zodDetails } from '../lib/errors.js';
import { audit, diff } from '../services/audit.js';
import { syncUsage } from '../services/mediaUsage.js';
import { contentChanged } from '../services/publish.js';
import * as settings from '../services/settings.js';
import { escapeRegex } from '../lib/listQuery.js';
import { blockJsonSchemas } from '#shared/blocks';
import { collectionSchemas, COLLECTION_META, settingsSchemas, SETTINGS_META, menuSchemas, MODULES, seoSettingsSchema } from '#shared/cms';
import { quoteSchema, customerSchema, ENQUIRY_STATUSES, EVENT_TYPES, QUOTE_STATUSES, ENQUIRY_SOURCES } from '#shared/ops';

const toJson = (s) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' });

// ---------------------------------------------------------------- editor schemas (drive the admin forms)
let schemaCache = null;
export function schemas(req, res) {
  schemaCache ||= {
    blocks: blockJsonSchemas(),
    collections: Object.fromEntries(Object.entries(collectionSchemas).map(([k, s]) => { const { publicPath, ...m } = COLLECTION_META[k]; return [k, { ...m, hasPublicPage: Boolean(publicPath), schema: toJson(s) }]; })),
    settings: Object.fromEntries(Object.entries(settingsSchemas).map(([k, s]) => [k, { label: SETTINGS_META[k], schema: toJson(s) }])),
    seo: toJson(seoSettingsSchema),
    quote: toJson(quoteSchema),
    customer: toJson(customerSchema),
    enums: { enquiryStatuses: ENQUIRY_STATUSES, enquirySources: ENQUIRY_SOURCES, eventTypes: EVENT_TYPES, quoteStatuses: QUOTE_STATUSES },
    modules: MODULES,
  };
  res.json({ data: schemaCache });
}

/** Options for reference pickers. */
export async function lookup(req, res) {
  const q = req.valid.query.q;
  const rx = q ? new RegExp(escapeRegex(q), 'i') : null;
  const map = {
    products: async () => (await Product.find(rx ? { name: rx } : {}, { name: 1, slug: 1, image: 1, status: 1, priceExVatCents: 1, pricingUnit: 1, sku: 1 }).sort({ name: 1 }).limit(200).lean()).map((d) => ({ value: d.slug, id: d._id, label: d.name, image: d.image, status: d.status, priceExVatCents: d.priceExVatCents, pricingUnit: d.pricingUnit, sku: d.sku })),
    categories: async () => (await ProductCategory.find({}, { name: 1 }).sort({ order: 1 }).lean()).map((d) => ({ value: d._id, label: d.name })),
    galleries: async () => (await Gallery.find({}, { title: 1, slug: 1, cover: 1 }).sort({ order: 1 }).lean()).map((d) => ({ value: d.slug, label: d.title, image: d.cover })),
    posts: async () => (await BlogPost.find(rx ? { title: rx } : {}, { title: 1, slug: 1, image: 1, status: 1 }).sort({ publishedAt: -1 }).limit(200).lean()).map((d) => ({ value: d.slug, label: d.title, image: d.image, status: d.status })),
    team: async () => (await TeamMember.find({}, { name: 1, role: 1, photo: 1 }).sort({ order: 1 }).lean()).map((d) => ({ value: d._id, label: `${d.name}${d.role ? ` — ${d.role}` : ''}`, image: d.photo })),
    caseStudies: async () => (await CaseStudy.find({}, { title: 1, slug: 1, status: 1, cover: 1 }).lean()).map((d) => ({ value: d.slug, label: d.title, status: d.status, image: d.cover })),
    services: async () => (await Service.find({}, { name: 1, slug: 1, status: 1, image: 1 }).sort({ order: 1 }).lean()).map((d) => ({ value: d.slug, label: d.name, status: d.status, image: d.image })),
    faqGroups: async () => (await FAQ.distinct('group')).map((g) => ({ value: g, label: g })),
    forms: async () => (await Form.find({}, { key: 1, name: 1 }).lean()).map((d) => ({ value: d.key, label: d.name })),
    pages: async () => (await Page.find({}, { title: 1, path: 1 }).sort({ path: 1 }).lean()).map((d) => ({ value: d.path, label: `${d.title} (${d.path})` })),
    customers: async () => (req.user.permissions.includes('customers.read') ? (await Customer.find(rx ? { $or: [{ name: rx }, { email: rx }] } : {}, { name: 1, email: 1 }).sort({ name: 1 }).limit(50).lean()).map((d) => ({ value: String(d._id), label: `${d.name} <${d.email}>` })) : []),
    enquiries: async () => (req.user.permissions.includes('enquiries.read') ? (await Enquiry.find(rx ? { $or: [{ name: rx }, { number: rx }] } : {}, { name: 1, number: 1 }).sort({ createdAt: -1 }).limit(50).lean()).map((d) => ({ value: String(d._id), label: `${d.number} — ${d.name}` })) : []),
  };
  res.json({ data: await map[req.valid.params.collection]() });
}

// ---------------------------------------------------------------- menus
export async function menus(req, res) {
  const list = await Menu.find().lean();
  res.json({ data: Object.fromEntries(list.map((m) => [m._id, m.items])) });
}
export async function menu(req, res) {
  const m = await Menu.findById(req.valid.params.key).lean();
  res.json({ data: m?.items || [] });
}
export async function saveMenu(req, res) {
  const key = req.valid.params.key;
  const r = menuSchemas[key].safeParse(req.body.items);
  if (!r.success) throw unprocessable('Please fix the menu items', zodDetails(r.error).map((d) => ({ ...d, path: `items.${d.path}` })));
  const before = await Menu.findById(key).lean();
  await Menu.updateOne({ _id: key }, { $set: { items: r.data, updatedBy: req.user.id } }, { upsert: true });
  await syncUsage('menus', key, `${key} menu`, r.data);
  await audit(req, 'menus.updated', 'menus', key, `${key} menu updated (${r.data.length} items)`, diff({ items: before?.items }, { items: r.data }));
  contentChanged('menus');
  res.json({ data: r.data });
}

// ---------------------------------------------------------------- website settings
export async function allSettings(req, res) { res.json({ data: await settings.getAllSettings() }); }
export async function settingGroup(req, res) {
  if (!settingsSchemas[req.valid.params.group]) throw notFound('Settings group');
  res.json({ data: await settings.getSetting(req.valid.params.group) });
}
export async function saveSettingGroup(req, res) {
  const g = req.valid.params.group;
  const { before, after } = await settings.updateSetting(g, req.body, req.user.id);
  await syncUsage('settings', g, `${SETTINGS_META[g]} settings`, after);
  await audit(req, 'settings.updated', 'settings', g, `${SETTINGS_META[g]} updated`, diff(before, after));
  contentChanged('settings');
  res.json({ data: after });
}

// ---------------------------------------------------------------- SEO
export async function seoSettings(req, res) { res.json({ data: await settings.getSeoSettings() }); }
export async function saveSeoSettings(req, res) {
  const { before, after } = await settings.updateSeoSettings(req.body, req.user.id);
  await syncUsage('settings', 'seo', 'SEO settings', after);
  await audit(req, 'seo.settings_updated', 'seo', 'seo', 'Site-wide SEO settings updated', diff(before, after));
  contentChanged('seo');
  res.json({ data: after });
}
/** Per-page SEO health check (titles, descriptions, H1 section, noindex). */
export async function seoOverview(req, res) {
  const list = await Page.find({}, { title: 1, path: 1, status: 1, seo: 1, 'blocks.type': 1 }).sort({ path: 1 }).lean();
  const titles = new Map();
  for (const p of list) if (p.seo?.title) titles.set(p.seo.title, (titles.get(p.seo.title) || 0) + 1);
  const data = list.map((p) => {
    const s = p.seo || {};
    const issues = [];
    if (!s.title) issues.push('No SEO title'); else { if (s.title.length > 60) issues.push('Title longer than 60 characters'); if (titles.get(s.title) > 1) issues.push('Duplicate title'); }
    if (!s.description) issues.push('No meta description'); else if (s.description.length > 160) issues.push('Description longer than 160 characters'); else if (s.description.length < 70) issues.push('Description shorter than 70 characters');
    if (!['hero', 'pageHeader'].includes(p.blocks?.[0]?.type)) issues.push('First section is not a heading (H1) section');
    return { id: p._id, title: p.title, path: p.path, status: p.status, seoTitle: s.title, description: s.description, noindex: Boolean(s.noindex), focusKeyword: s.focusKeyword, issues };
  });
  res.json({ data, meta: { pages: data.length, withIssues: data.filter((d) => d.issues.length).length } });
}

// ---------------------------------------------------------------- forms
export async function forms(req, res) { res.json({ data: (await Form.find().lean()).map((f) => ({ ...f, id: f._id })) }); }
export async function form(req, res) {
  const f = await Form.findOne({ key: req.valid.params.key }).lean();
  if (!f) throw notFound('Form');
  res.json({ data: { ...f, id: f._id } });
}
export async function saveForm(req, res) {
  const f = await Form.findOne({ key: req.valid.params.key }).lean();
  if (!f) throw notFound('Form');
  const data = req.body;
  await Form.updateOne({ _id: f._id }, { $set: { ...data, updatedBy: req.user.id } });
  await audit(req, 'forms.updated', 'forms', f._id, `Form “${data.name}” updated`, diff({ notifyEmails: f.notifyEmails, fields: f.steps.flatMap((s) => s.fields.map((x) => x.name)) }, { notifyEmails: data.notifyEmails, fields: data.steps.flatMap((s) => s.fields.map((x) => x.name)) }));
  contentChanged('forms');
  res.json({ data: { ok: true } });
}

// ---------------------------------------------------------------- dashboard
export async function dashboard(req, res) {
  const since = new Date(Date.now() - 30 * 86400_000);
  const can = (x) => req.user.permissions.includes(x);
  const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
  const [pages, drafts, enquiriesNew, enquiries30, followUpsDue, myEnquiries, quotesOpen, ordersPending, paid30, media, products, posts, testimonials, recent, latestEnquiries, latestOrders] = await Promise.all([
    Page.countDocuments(), Page.countDocuments({ $or: [{ dirty: true }, { status: { $ne: 'published' } }] }),
    can('enquiries.read') ? Enquiry.countDocuments({ status: 'new' }) : null,
    can('enquiries.read') ? Enquiry.countDocuments({ createdAt: { $gte: since } }) : null,
    can('enquiries.read') ? Enquiry.countDocuments({ nextFollowUpAt: { $lte: endOfToday } }) : null,
    can('enquiries.read') ? Enquiry.countDocuments({ assignee: req.user.id, status: { $in: ['new', 'contacted', 'quoted'] } }) : null,
    can('quotes.read') ? Quote.countDocuments({ status: 'sent' }) : null,
    can('orders.read') ? Order.countDocuments({ status: 'pending_confirmation' }) : null,
    can('payments.read') ? Payment.aggregate([{ $match: { status: 'succeeded', updatedAt: { $gte: since } } }, { $group: { _id: null, sum: { $sum: '$amountCents' }, n: { $sum: 1 } } }]) : null,
    Media.countDocuments(), Product.countDocuments({ status: 'published' }), BlogPost.countDocuments({ status: 'published' }), Testimonial.countDocuments({ status: 'published' }),
    can('audit.read') ? AuditLog.find({ category: { $ne: 'security' } }).sort({ at: -1 }).limit(8).lean() : [],
    can('enquiries.read') ? Enquiry.find({}, { number: 1, name: 1, eventType: 1, status: 1, createdAt: 1, formKey: 1 }).sort({ createdAt: -1 }).limit(5).lean() : [],
    can('orders.read') ? Order.find().sort({ createdAt: -1 }).limit(5).lean() : [],
  ]);
  res.json({ data: {
    counts: { pages, drafts, media, products, posts, testimonials, enquiriesNew, enquiries30, followUpsDue, myEnquiries, quotesOpen, ordersPending, payments30: paid30 ? { amountCents: paid30[0]?.sum || 0, count: paid30[0]?.n || 0 } : null },
    recentActivity: recent.map((a) => ({ id: String(a._id), at: a.at, actor: a.actor?.name, summary: a.summary, action: a.action })),
    latestEnquiries: latestEnquiries.map((s) => ({ id: String(s._id), number: s.number, formKey: s.formKey, name: s.name, eventType: s.eventType, status: s.status, at: s.createdAt })),
    latestOrders: latestOrders.map((o) => ({ id: String(o._id), number: o.number, name: `${o.customer?.firstName} ${o.customer?.lastName}`, totalCents: o.totals?.total, status: o.status, hireDate: o.hireDate })),
  } });
}

// ---------------------------------------------------------------- audit & security log
export async function auditLog(req, res) {
  const q = req.valid.query;
  const f = {};
  if (q.category) f.category = q.category === 'content' ? { $in: ['content', null] } : q.category;
  if (q.entityType) f.entityType = q.entityType;
  if (q.entityId) f.entityId = q.entityId;
  if (q.actor) f['actor.id'] = q.actor;
  if (q.action) f.action = q.action;
  if (q.from || q.to) f.at = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const [items, total] = await Promise.all([AuditLog.find(f).sort({ at: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), AuditLog.countDocuments(f)]);
  res.json({ data: items.map((a) => ({ id: String(a._id), at: a.at, category: a.category || 'content', level: a.level, actor: a.actor, action: a.action, entityType: a.entityType, entityId: a.entityId, summary: a.summary, changes: a.changes, ip: a.ip })), meta: { total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)) } });
}

// ------------------------------------------------------------------ redirect import/export + 404 monitor (SEO)
import * as redirectsSvc from '../services/redirects.js';
import { config as _cfg } from '../config.js';
const siteHosts = () => [new URL(_cfg.SITE_URL).host, 'www.marqueehire.ie', 'marqueehire.ie'];

export async function exportRedirects(req, res) {
  const { csv, count } = await redirectsSvc.exportRedirectsCsv();
  await audit(req, 'export', 'redirects', null, `Exported ${count} redirects`);
  res.type('text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="redirects-${new Date().toISOString().slice(0, 10)}.csv"`).send(csv);
}
export async function importRedirects(req, res) {
  const r = await redirectsSvc.importRedirectsCsv(req.body.csv, { dryRun: Boolean(req.body.dryRun), by: req.user.id, siteHosts: siteHosts() });
  if (!r.dryRun && (r.created || r.updated)) {
    await audit(req, 'import', 'redirects', null, `Imported redirects: ${r.created} created, ${r.updated} updated, ${r.errors.length} rejected`);
    contentChanged('redirects', []);
  }
  res.json({ data: r });
}
export const notFoundList = async (req, res) => res.json(await redirectsSvc.listNotFound(req.valid.query));
export async function notFoundUpdate(req, res) {
  await redirectsSvc.setNotFoundIgnored(req.params.id, req.body.ignored);
  res.json({ data: { ok: true } });
}
export async function notFoundDelete(req, res) {
  await redirectsSvc.deleteNotFound(req.params.id);
  res.status(204).end();
}
