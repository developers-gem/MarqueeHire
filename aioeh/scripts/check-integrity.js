// @ts-check
/**
 * Database integrity audit: every cross-collection reference must point at an existing document.
 *   npm run check:integrity            (reads MONGODB_URI from .env)
 * Exit code 1 when a broken reference is found; prints one line per problem.
 * Run it after imports, restores and before every release (it is part of the release checklist in docs/DEPLOYMENT.md).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { config } from '../src/server/config.js';
import * as M from '../src/server/models/index.js';

const problems = [];
const warn = [];
const add = (area, msg) => problems.push(`${area}: ${msg}`);

/** Field names that hold a media id (string) or a list of them, anywhere in a document or CMS block tree. */
const MEDIA_FIELDS = new Set(['image', 'images', 'gallery', 'cover', 'photo', 'media', 'ogImage', 'defaultOgImage', 'logo', 'poster', 'backgroundImage', 'avatar', 'mediaId']);
/** All media ids referenced inside an arbitrary object: media-named fields holding ids, and media objects ({ id, src }). */
function mediaIds(value, out = new Set(), key = '') {
  if (typeof value === 'string') { if (MEDIA_FIELDS.has(key) && value && !/^(https?:|\/)/.test(value)) out.add(value); }
  else if (Array.isArray(value)) value.forEach((v) => mediaIds(v, out, key));
  else if (value && typeof value === 'object') {
    if (typeof value.id === 'string' && typeof value.src === 'string' && MEDIA_FIELDS.has(key)) out.add(value.id);
    for (const [k, v] of Object.entries(value)) if (k !== 'id') mediaIds(v, out, MEDIA_FIELDS.has(k) ? k : MEDIA_FIELDS.has(key) && typeof v !== 'object' ? '' : k);
  }
  return out;
}

export async function checkIntegrity() {
  const ids = async (Model, filter = {}) => new Set((await Model.find(filter, { _id: 1 }).lean()).map((d) => String(d._id)));
  const media = await ids(M.Media);
  const categories = await ids(M.ProductCategory);
  const customers = await ids(M.Customer);
  const orders = await ids(M.Order);
  const enquiries = await ids(M.Enquiry);
  const quotes = await ids(M.Quote);
  const users = await ids(M.User);
  const roles = await ids(M.Role);
  const permissions = await ids(M.Permission);
  const products = await ids(M.Product);
  const paymentRequests = await ids(M.PaymentRequest);
  const payments = await ids(M.Payment);

  const checkMedia = (area, id, refs) => { for (const m of refs) if (!media.has(m)) add(area, `${id} → missing media ${m}`); };

  // ---- content → media / categories
  for (const p of await M.Product.find({}).lean()) {
    if (!p.categories?.length) add('products', `${p._id} (${p.slug}) has no category`);
    for (const c of p.categories || []) if (!categories.has(c)) add('products', `${p._id} (${p.slug}) → missing category ${c}`);
    checkMedia('products', `${p._id} (${p.slug})`, mediaIds({ image: p.image, gallery: p.gallery }));
  }
  for (const c of await M.ProductCategory.find({}).lean()) {
    checkMedia('categories', c._id, mediaIds({ image: c.image }));
  }
  const live = await M.ProductCategory.find({ status: { $ne: 'draft' } }, { slug: 1 }).lean();
  for (const c of live) if (!(await M.Product.exists({ categories: c._id, status: 'published' }))) warn.push(`categories: ${c.slug} has no published products`);
  for (const [Model, area] of [[M.BlogPost, 'posts'], [M.Gallery, 'galleries'], [M.CaseStudy, 'case studies'], [M.Service, 'services'], [M.TeamMember, 'team'], [M.Testimonial, 'testimonials'], [M.Job, 'jobs']]) {
    for (const d of await Model.find({}).lean()) { const { _id, createdBy, updatedBy, ...rest } = d; checkMedia(area, `${_id}${d.slug ? ` (${d.slug})` : ''}`, mediaIds(rest)); }
  }
  for (const p of await M.Page.find({}).lean()) checkMedia('pages', `${p._id} ${p.draft?.path || p.published?.path || ''}`, mediaIds({ draft: p.draft, published: p.published }));
  for (const s of await M.PageSection.find({}).lean()) checkMedia('section library', s._id, mediaIds(s.data));
  const seo = await M.SEOSettings.findOne({}).lean();
  if (seo) checkMedia('seo settings', 'default', mediaIds({ defaultOgImage: seo.defaultOgImage }));
  for (const w of await M.WebsiteSettings.find({}).lean()) checkMedia('website settings', w._id, mediaIds(w));

  // ---- media usage index matches reality (usage rows for deleted media)
  for (const u of await M.MediaUsage.find({}).lean()) if (!media.has(String(u.media))) add('media usage', `${u.entityType}/${u.entityId} → missing media ${u.media}`);

  // ---- menus → internal links resolve to a page, a typed route or a redirect
  const pagePaths = new Set((await M.Page.find({ status: 'published' }, { 'published.path': 1 }).lean()).map((p) => p.published?.path));
  const redirects = new Set((await M.Redirect.find({ active: true }, { from: 1 }).lean()).map((r) => r.from));
  const typed = /^\/(product-hire\/|product\/|news\/|gallery\/|careers\/|case-studies\/|testimonials\/$|faqs\/$|basket\/$|checkout\/$|search|sitemap\/$|pay-online\/|pay\/|order\/)/;
  const productSlugs = new Set((await M.Product.find({ status: 'published' }, { slug: 1 }).lean()).map((p) => `/product/${p.slug}/`));
  const catSlugs = new Set((await M.ProductCategory.find({}, { slug: 1 }).lean()).map((c) => `/product-hire/${c.slug}/`));
  // generic: any object with an href anywhere in the menu tree (header mega menu, footer columns, legal links)
  const walk = (node, key) => { if (Array.isArray(node)) node.forEach((n) => walk(n, key)); else if (node && typeof node === 'object') { if (typeof node.href === 'string') checkLink(key, node.href, node.label || node.title); for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, key); } };
  function checkLink(key, href, label) {
    if (!href || !href.startsWith('/') || href.startsWith('//')) return;
    const p = href.split(/[?#]/)[0];
    if (pagePaths.has(p) || redirects.has(p) || productSlugs.has(p) || catSlugs.has(p) || p === '/product-hire/') return;
    if (/^\/product\//.test(p) || /^\/product-hire\/[^/]+\/$/.test(p)) return add('menus', `${key}: "${label}" → ${href} (no such product/category)`);
    if (typed.test(p)) return;
    add('menus', `${key}: "${label}" → ${href} (no published page)`);
  }
  for (const m of await M.Menu.find({}).lean()) { const { _id, createdAt, updatedAt, __v, ...tree } = m; walk(tree, _id); }

  // ---- operations relationships
  for (const e of await M.Enquiry.find({}, { customer: 1, assignee: 1, number: 1 }).lean()) {
    if (e.customer && !customers.has(String(e.customer))) add('enquiries', `${e.number} → missing customer ${e.customer}`);
    if (e.assignee && !users.has(String(e.assignee))) add('enquiries', `${e.number} → missing assignee ${e.assignee}`);
  }
  for (const q of await M.Quote.find({}).lean()) {
    if (q.enquiry && !enquiries.has(String(q.enquiry))) add('quotes', `${q.number} → missing enquiry ${q.enquiry}`);
    if (q.customer && !customers.has(String(q.customer))) add('quotes', `${q.number} → missing customer ${q.customer}`);
    for (const l of q.items || []) if (l.product && !products.has(String(l.product))) warn.push(`quotes: ${q.number} line "${l.description || ''}" → product ${l.product} no longer exists (line text kept)`);
  }
  for (const o of await M.Order.find({}).lean()) {
    if (o.customerId && !customers.has(String(o.customerId))) add('orders', `${o.number} → missing customer ${o.customerId}`);
    if (!o.customerId) add('orders', `${o.number} has no customer link`);
    if (o.enquiry && !enquiries.has(String(o.enquiry))) add('orders', `${o.number} → missing enquiry ${o.enquiry}`);
  }
  for (const p of await M.Payment.find({}).lean()) {
    if (p.order && !orders.has(String(p.order))) add('payments', `${p._id} (${p.reference}) → missing order ${p.order}`);
    if (p.customer && !customers.has(String(p.customer))) add('payments', `${p._id} → missing customer ${p.customer}`);
    if (p.paymentRequest && !paymentRequests.has(String(p.paymentRequest))) add('payments', `${p._id} → missing payment request ${p.paymentRequest}`);
  }
  for (const r of await M.PaymentRequest.find({}).lean()) {
    if (r.order && !orders.has(String(r.order))) add('payment requests', `${r._id} → missing order ${r.order}`);
    if (r.quote && !quotes.has(String(r.quote))) add('payment requests', `${r._id} → missing quote ${r.quote}`);
    if (r.payment && !payments.has(String(r.payment))) add('payment requests', `${r._id} → missing payment ${r.payment}`);
  }
  // order money must agree with its payments (paid amounts are derived from provider-confirmed payments only)
  for (const o of await M.Order.find({ amountPaidCents: { $gt: 0 } }).lean()) {
    const paid = (await M.Payment.find({ order: String(o._id), status: { $in: ['succeeded', 'partially_refunded', 'refunded'] } }).lean()).reduce((s, p) => s + p.amountCents, 0);
    if (paid !== o.amountPaidCents) add('orders', `${o.number} amountPaid ${o.amountPaidCents} ≠ sum of successful payments ${paid}`);
  }

  // ---- access control
  for (const u of await M.User.find({}, { email: 1, role: 1 }).lean()) if (!roles.has(u.role)) add('users', `${u.email} → missing role ${u.role}`);
  for (const r of await M.Role.find({}).lean()) for (const p of r.permissions || []) if (!permissions.has(p)) add('roles', `${r._id} → unknown permission ${p}`);
  if (!(await M.User.exists({ role: 'super_admin', status: 'active' }))) add('users', 'no active Super Admin');

  // ---- redirects: one hop, no loops, no 410 targets
  const rules = await M.Redirect.find({ active: true }).lean();
  const byFrom = new Map(rules.map((r) => [r.from, r]));
  for (const r of rules) {
    if (r.code === 410 || !r.to?.startsWith('/')) continue;
    const next = byFrom.get(r.to.split('?')[0]);
    if (next) add('redirects', `${r.from} → ${r.to} → ${next.to || '410'} (chain)`);
  }
  return { problems, warnings: warn };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await mongoose.connect(config.MONGODB_URI);
  const { problems: p, warnings: w } = await checkIntegrity();
  for (const x of w) console.log('WARN ', x);
  for (const x of p) console.log('ERROR', x);
  console.log(`\n${p.length} broken reference(s), ${w.length} warning(s)`);
  await mongoose.disconnect();
  process.exitCode = p.length ? 1 : 0;
}
