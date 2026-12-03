// @ts-check
/**
 * Idempotent seed / migration loader: imports the migrated WordPress content (data/extracted) and the
 * authored CMS content (data/content) into MongoDB. Safe to re-run: existing documents are kept unless
 * --reset is passed.
 *
 *   node src/seed.js            # insert anything missing (also migrates Phase 3 data: settings → WebsiteSettings/SEOSettings,
 *                               #   form submissions → Enquiries, order customers → Customers; tops up new permissions)
 *   node src/seed.js --reset    # wipe content collections and reload (users, roles, enquiries, quotes, customers, orders untouched)
 *
 * Super Admin: ADMIN_EMAIL / ADMIN_PASSWORD env vars (a random password is generated and printed if absent).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import argon2 from 'argon2';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import * as M from './models/index.js';
import { DEFAULT_ROLES, ALL_PERMISSIONS, MODULES } from '#shared/cms';
import { settingsSchemas, seoSettingsSchema } from '#shared/cms';
import { upsertFromContact } from './services/customers.js';
import { mapFormValues } from './services/enquiries.js';
import { validateBlocks } from '#shared/blocks';
import { syncUsage } from './services/mediaUsage.js';

const read = (p) => JSON.parse(fs.readFileSync(path.join(config.DATA_DIR, p), 'utf8'));
const SYSTEM_PATHS = ['/', '/marquee-hire/', '/product-hire/', '/contact-us/', '/receive-an-estimate/', '/gallery/', '/testimonials/', '/news/', '/careers/', '/pay-online/', '/privacy-policy/', '/cookie-policy/', '/terms-conditions/', '/faqs/'];

/** Phase 2 block format ({surface, anchor}) → Phase 3 ({settings}) */
const toSection = (b) => ({ id: b.id, type: b.type, enabled: b.enabled ?? true, settings: { ...(b.surface ? { background: b.surface } : {}), ...(b.anchor ? { anchor: b.anchor } : {}) }, data: b.data });

export async function seed({ reset = false, quiet = false } = {}) {
  const log = (...a) => !quiet && console.log(...a);
  if (reset) {
    for (const m of [M.Media, M.MediaUsage, M.Page, M.PageRevision, M.PageSection, M.Service, M.BlogPost, M.ProductCategory, M.Product, M.Gallery, M.Testimonial, M.FAQ, M.TeamMember, M.CaseStudy, M.Job, M.Form, M.Menu, M.WebsiteSettings, M.SEOSettings, M.Redirect]) await m.deleteMany({});
  }
  const upsertMany = async (Model, docs) => {
    if (!docs.length) return 0;
    const r = await Model.bulkWrite(docs.map((d) => ({ updateOne: { filter: { _id: d._id }, update: { $setOnInsert: d }, upsert: true } })), { ordered: false });
    return r.upsertedCount;
  };

  // permission catalogue + roles. System roles are seeded once (Super Admin edits persist); permissions that are
  // new since the last run (new modules) are granted to system roles according to the defaults.
  let known = new Set((await M.Permission.find({}, { _id: 1 }).lean()).map((p) => p._id));
  // upgrading a database that predates the catalogue: permissions held by existing roles (other than Super Admin, which
  // is always topped up to everything) approximate the old catalogue; anything else is new and granted per the defaults
  if (!known.size) known = new Set((await M.Role.find({ _id: { $ne: 'super_admin' } }, { permissions: 1 }).lean()).flatMap((r) => r.permissions));
  const fresh = known.size ? ALL_PERMISSIONS.filter((p) => !known.has(p)) : [];
  await M.Permission.bulkWrite(ALL_PERMISSIONS.map((id) => { const [module, action] = id.split('.'); return { updateOne: { filter: { _id: id }, update: { $set: { module, action, label: `${MODULES[module]}: ${action}` } }, upsert: true } }; }));
  await M.Permission.deleteMany({ _id: { $nin: ALL_PERMISSIONS } });
  log('roles', await upsertMany(M.Role, DEFAULT_ROLES));
  for (const r of DEFAULT_ROLES) {
    const grant = r._id === 'super_admin' ? ALL_PERMISSIONS : fresh.filter((p) => r.permissions.includes(p));
    if (grant.length) await M.Role.updateOne({ _id: r._id }, { $addToSet: { permissions: { $each: grant } } });
  }
  await M.Role.updateMany({}, { $pull: { permissions: { $nin: ALL_PERMISSIONS } } });
  if (fresh.length) log('new permissions granted', fresh.length);

  // media
  const overrides = read('content/media-overrides.json');
  const media = read('extracted/media.json').map((m) => ({ _id: m.id, kind: 'image', provider: 'local', file: m.file, width: m.width, height: m.height, format: 'webp', alt: m.alt, title: '', folder: m.folder, blurDataUrl: m.blurDataUrl, dominantColor: m.dominantColor, legacyUrl: m.legacyUrl, ...(overrides[m.id] || {}) }));
  for (const m of media) {
    try { m.bytes = fs.statSync(path.join(config.STORAGE_DIR, 'media', m.file)).size; } catch { m.bytes = 0; }
  }
  log('media', await upsertMany(M.Media, media));

  // catalogue
  const cats = read('extracted/categories.json').map(({ id, ...c }) => ({ _id: id, ...c }));
  log('categories', await upsertMany(M.ProductCategory, cats));
  const products = read('extracted/products.json').map(({ id, primaryCategory, images = [], purchasable, priceOnRequest, ...p }) => ({
    _id: id, ...p, image: images[0], gallery: images.slice(1),
    orderMode: purchasable && !priceOnRequest && p.priceExVatCents > 0 ? 'online' : 'quote', pricingUnit: p.kind === 'package' ? 'set' : 'item', availability: priceOnRequest ? 'on_request' : 'available',
    specifications: [...(p.caseSize > 1 ? [{ label: 'Supplied in', value: `Cases of ${p.caseSize}` }] : []), ...(p.minQty > 1 ? [{ label: 'Minimum order', value: String(p.minQty) }] : [])],
  }));
  log('products', await upsertMany(M.Product, products));

  // editorial
  const posts = read('extracted/posts.json').map(({ id, updatedAt, ...p }) => ({ _id: id, ...p, publishedAt: new Date(p.publishedAt) }));
  log('posts', await upsertMany(M.BlogPost, posts));
  log('testimonials', await upsertMany(M.Testimonial, read('extracted/testimonials.json').map(({ id, ...t }) => ({ _id: id, ...t }))));
  log('galleries', await upsertMany(M.Gallery, read('extracted/galleries.json').map(({ id, ...g }) => ({ _id: id, ...g }))));
  log('jobs', await upsertMany(M.Job, read('extracted/jobs.json').map(({ id, ...j }) => ({ _id: id, ...j, postedAt: new Date(j.postedAt) }))));
  log('faqs', await upsertMany(M.FAQ, read('content/faqs.json').map(({ id, ...f }) => ({ _id: id, status: 'published', ...f }))));
  log('forms', await upsertMany(M.Form, read('content/forms.json').map((f) => ({ _id: `form_${f.key}`, ...f }))));

  // team & case studies — only verifiable facts from the client's own site
  log('team', await upsertMany(M.TeamMember, [{ _id: 'team_ger-oleary', name: 'Ger O’Leary', role: 'Managing Director', bio: '', order: 0, active: true }]));
  const cobh = posts.find((p) => p.slug === 'iarnrod-eireann-all-in-one-in-cobh-for-150');
  log('caseStudies', await upsertMany(M.CaseStudy, cobh ? [{
    _id: 'case_cobh-150', slug: 'cobh-150-iarnrod-eireann', title: 'Cobh 150 celebrations for Iarnród Éireann', eventType: 'corporate', location: 'Cobh, Co. Cork',
    eventDate: '2012', summary: 'Almost 4,000 sq ft of marquee with lighting, generators, wiring and staging for Iarnród Éireann’s Cobh 150 celebrations.',
    body: cobh.html, gallery: [], quote: 'I can honestly say that All in One are the most professional marquee providers that I have ever used and would recommend them highly.',
    quoteAuthor: 'Events & PR, Iarnród Éireann', status: 'draft', seo: {},
  }] : []));

  // pages (draft = published at import)
  const legal = read('extracted/legal.json');
  const pages = read('content/pages.json').map((p) => {
    const conv = (bs = []) => bs.map(toSection).map((b) => (b.type === 'richText' && String(b.data.html).startsWith('@legal:') ? { ...b, data: { ...b.data, html: legal[String(b.data.html).slice(7)] || '' } } : b));
    const parse = (set) => {
      const v = validateBlocks(set);
      if (!v.ok) throw new Error(`Seed page ${p.path} invalid: ${JSON.stringify(v.errors.slice(0, 3))}`);
      return v.blocks; // stored with schema defaults applied
    };
    const blocks = parse(conv(p.blocks));
    const footerBlocks = parse(conv(p.footerBlocks));
    const seo = { ...p.seo, noindex: Boolean(p.noindex) };
    const snapshot = { path: p.path, title: p.title, template: p.template, blocks, footerBlocks, seo, version: 1, publishedAt: new Date(), publishedBy: 'migration' };
    const draft = p.status === 'draft'; // e.g. /real-events/ stays unpublished until case studies are approved
    return { _id: p.id, path: p.path, title: p.title, template: p.template, blocks, footerBlocks, seo, status: draft ? 'draft' : 'published', published: draft ? null : snapshot, dirty: draft, version: draft ? 0 : 1, system: SYSTEM_PATHS.includes(p.path) };
  });
  log('pages', await upsertMany(M.Page, pages));

  // services (from the homepage "what we do" cards) and the section library
  const home = pages.find((p) => p.path === '/');
  const grid = home?.blocks.find((b) => b.type === 'serviceGrid');
  const EVENT_OF = { Weddings: ['wedding'], 'Corporate events': ['corporate'], Parties: ['party'], Festivals: ['festival'], 'Long term hire': ['long-term'] };
  const ICON_OF = { Weddings: 'heart', 'Corporate events': 'briefcase', Parties: 'party', Festivals: 'music', 'Long term hire': 'calendar', 'Planning service': 'star' };
  log('services', await upsertMany(M.Service, (grid?.data.items || []).map((i, n) => ({
    _id: `svc_${i.href.split('/').filter(Boolean).pop()}`, name: i.title, slug: i.href.split('/').filter(Boolean).pop(), summary: i.text, image: i.media, href: i.href,
    icon: ICON_OF[i.title] || 'marquee', eventTypes: EVENT_OF[i.title] || [], featured: true, order: n, status: 'published', seo: {}, description: '',
  }))));
  const libFrom = (id, name, category, description) => { const b = home?.blocks.find((x) => x.id === id); return b && { _id: `sec_${id.replace(/[^a-z0-9]/g, '')}`, name, category, description, type: b.type, data: b.data, settings: b.settings || {} }; };
  log('section library', await upsertMany(M.PageSection, [libFrom('home-cta', 'Standard estimate CTA banner', 'conversion', 'Call to action with phone number — use at the end of service pages'), libFrom('home-trust', 'Trust bar (awards & experience)', 'trust', 'Short proof points under a hero')].filter(Boolean)));

  // navigation
  const menus = read('content/menus.json');
  log('menus', await upsertMany(M.Menu, Object.entries(menus).map(([k, items]) => ({ _id: k, items }))));

  // website + SEO settings (singletons). Phase 3 stored each group in a `settings` collection — migrate it if present.
  const raw = read('content/settings.json');
  const legacy = Object.fromEntries((await M.Page.db.collection('settings').find().toArray().catch(() => [])).map((d) => [d._id, d.value]));
  const groupVal = (g) => { const v = legacy[g] ?? raw[g] ?? {}; const r = settingsSchemas[g]?.safeParse(v); return r?.success ? r.data : v; };
  if (!(await M.WebsiteSettings.exists({ _id: 'site' }))) {
    await M.WebsiteSettings.create({ _id: 'site', ...Object.fromEntries(M.SETTINGS_GROUPS.map((g) => [g, groupVal(g)])) });
    log('website settings', 1, Object.keys(legacy).length ? '(migrated from Phase 3)' : '');
  }
  else {
    // groups saved before a field existed: add the new fields' starting values (never overwrites existing values)
    const ws = await M.WebsiteSettings.findById('site').lean();
    const fill = {};
    for (const g of M.SETTINGS_GROUPS) for (const [k, v] of Object.entries(raw[g] || {})) if (ws?.[g] && !(k in ws[g])) fill[`${g}.${k}`] = v;
    if (Object.keys(fill).length) { await M.WebsiteSettings.updateOne({ _id: 'site' }, { $set: fill }); log('settings fields added', Object.keys(fill).join(', ')); }
  }
  if (!(await M.SEOSettings.exists({ _id: 'seo' }))) {
    const d = seoSettingsSchema.safeParse({ ...(raw.seoDefaults || {}), ...(legacy.seoDefaults || {}), organization: { type: 'LocalBusiness', areaServed: ['Ireland'] } });
    await M.SEOSettings.create({ _id: 'seo', ...(d.success ? d.data : raw.seoDefaults) });
    log('seo settings', 1);
  }
  log('redirects', await upsertMany(M.Redirect, read('extracted/redirects.json').map((r, i) => ({ _id: `rd_m${i}`, ...r, source: 'migration', active: true }))));
  // Phase 6 SEO-audit rules (stable ids from the path). Rules never edited in the CMS are kept in sync with the file;
  // a rule an editor has changed (updatedBy set) is left alone.
  let seoRules = 0;
  for (const r of read('content/redirects-seo.json')) {
    const doc = { from: r.from, to: r.to ?? null, code: r.code || 301, match: r.match || 'exact', note: r.note, source: 'seo-migration', active: true };
    const existing = await M.Redirect.findOne({ from: r.from }).lean();
    if (!existing) { await M.Redirect.create({ _id: `rd_seo_${crypto.createHash('sha1').update(r.from).digest('hex').slice(0, 10)}`, ...doc }); seoRules++; }
    else if (!existing.updatedBy && ['migration', 'seo-migration'].includes(existing.source) && (existing.to !== doc.to || existing.match !== doc.match || existing.code !== doc.code)) { await M.Redirect.updateOne({ _id: existing._id }, { $set: doc }); seoRules++; }
  }
  if (seoRules) log('SEO redirect rules added/updated', seoRules);

  // Migrated items may reference images that were never migrated (already 404 on the old site). Drop those references
  // so the CMS and website never request missing media; each one is logged for the content team.
  const mediaIds = new Set((await M.Media.find({}, { _id: 1 }).lean()).map((m) => String(m._id)));
  let dropped = 0;
  for (const [Model, single, lists] of [[M.BlogPost, ['image'], ['gallery']], [M.Product, ['image'], ['gallery']], [M.ProductCategory, ['image'], []], [M.CaseStudy, ['cover'], ['gallery']], [M.Service, ['image'], []], [M.TeamMember, ['photo'], []], [M.Gallery, ['cover'], []]]) {
    for (const d of await Model.find({}).lean()) {
      const $set = {}; const $unset = {};
      for (const f of single) if (d[f] && !mediaIds.has(String(d[f]))) { $unset[f] = 1; log(`  dropped missing media ${d[f]} from ${Model.modelName} ${d._id}.${f}`); }
      for (const f of lists) { const keep = (d[f] || []).filter((x) => mediaIds.has(String(x))); if (keep.length !== (d[f] || []).length) { $set[f] = keep; log(`  dropped ${(d[f] || []).length - keep.length} missing media from ${Model.modelName} ${d._id}.${f}`); } }
      if (Model === M.Gallery) {
        const keep = (d.images || []).filter((x) => mediaIds.has(String(x.media)));
        if (keep.length !== (d.images || []).length) { $set.images = keep; log(`  dropped ${(d.images || []).length - keep.length} missing media from Gallery ${d._id}.images`); }
        if (!d.cover || !mediaIds.has(String(d.cover))) { if (keep[0]) $set.cover = keep[0].media; }
      }
      if (Object.keys($set).length || Object.keys($unset).length) { dropped++; await Model.collection.updateOne({ _id: d._id }, { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) }); }
    }
  }
  if (dropped) log('items cleaned of missing media references', dropped);

  // media usage index
  let n = 0;
  for (const p of await M.Page.find().lean()) n += await syncUsage('pages', p._id, p.title, { blocks: p.blocks, footerBlocks: p.footerBlocks, seo: p.seo, published: p.published });
  for (const [type, Model, label] of [['services', M.Service, 'name'], ['products', M.Product, 'name'], ['categories', M.ProductCategory, 'name'], ['posts', M.BlogPost, 'title'], ['galleries', M.Gallery, 'title'], ['team', M.TeamMember, 'name'], ['caseStudies', M.CaseStudy, 'title'], ['sections', M.PageSection, 'name']]) {
    for (const d of await Model.find().lean()) n += await syncUsage(type, d._id, d[label], d);
  }
  for (const m of await M.Menu.find().lean()) n += await syncUsage('menus', m._id, `${m._id} menu`, m.items);
  const ws = await M.WebsiteSettings.findById('site').lean();
  for (const g of M.SETTINGS_GROUPS) n += await syncUsage('settings', g, `${g} settings`, ws?.[g] || {});
  n += await syncUsage('settings', 'seo', 'SEO settings', await M.SEOSettings.findById('seo').lean());
  log('media usage links', n);

  // Phase 4 → 5: product images/purchasable flags → main image + gallery, order mode, pricing unit, availability
  const legacyProducts = await M.Product.collection.find({ $or: [{ images: { $exists: true } }, { purchasable: { $exists: true } }] }).toArray();
  for (const p of legacyProducts) {
    const imgs = p.images || [];
    await M.Product.collection.updateOne({ _id: p._id }, {
      $set: { image: p.image || imgs[0] || null, gallery: p.gallery?.length ? p.gallery : imgs.slice(1), orderMode: p.orderMode || (p.purchasable !== false && !p.priceOnRequest && p.priceExVatCents > 0 ? 'online' : 'quote'), pricingUnit: p.pricingUnit || (p.kind === 'package' ? 'set' : 'item'), availability: p.availability || (p.priceOnRequest ? 'on_request' : 'available'), specifications: p.specifications || [] },
      $unset: { images: 1, purchasable: 1, priceOnRequest: 1 },
    });
  }
  if (legacyProducts.length) log('products migrated to Phase 5 fields', legacyProducts.length);

  // Phase 3 → 4 operational migration: form submissions → structured enquiries; order customers → Customers
  const subs = await M.Page.db.collection('submissions').find().toArray().catch(() => []);
  let migrated = 0;
  for (const sub of subs) {
    if (await M.Enquiry.exists({ 'meta.legacyId': String(sub._id) })) continue;
    const f = mapFormValues(sub.formKey, sub.data || {});
    if (!f.name) continue;
    const customer = f.email ? await upsertFromContact({ name: f.name, email: f.email, phone: f.phone }, 'enquiry') : null;
    await M.Enquiry.create({
      ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== '')), eventDate: f.eventDate ? new Date(f.eventDate) : undefined,
      number: await M.nextNumber('enquiry', 'ENQ'), source: ['estimate', 'contact', 'careers'].includes(sub.formKey) ? sub.formKey : 'api', formKey: sub.formKey,
      status: sub.status || 'new', data: sub.data, customer: customer?._id, aioReference: sub.aioReference, quoteValueCents: sub.quoteValueCents, notes: sub.notes || [],
      meta: { ...(sub.meta || {}), legacyId: String(sub._id) }, history: [{ type: 'created', byName: 'Migration', summary: 'Imported from the previous enquiry store' }],
      purgeAt: sub.purgeAt, createdAt: sub.createdAt,
    });
    migrated++;
  }
  if (migrated) log('enquiries migrated', migrated);
  let linked = 0;
  for (const o of await M.Order.find({ customerId: null }).lean()) {
    const c = o.customer?.email && (await upsertFromContact({ name: `${o.customer.firstName || ''} ${o.customer.lastName || ''}`.trim(), email: o.customer.email, phone: o.customer.phone, company: o.customer.company || undefined }, 'order'));
    if (c) { await M.Order.updateOne({ _id: o._id }, { $set: { customerId: c._id } }); linked++; }
  }
  if (linked) log('orders linked to customers', linked);

  // super admin
  let created = null;
  if (!(await M.User.exists({ role: 'super_admin' }))) {
    const email = process.env.ADMIN_EMAIL || 'admin@aioeh.local';
    const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
    await M.User.create({ email, name: 'Super Admin', role: 'super_admin', passwordHash: await argon2.hash(password, { type: argon2.argon2id }), passwordChangedAt: new Date() });
    created = { email, password };
    log(`\nSuper Admin created: ${email}${process.env.ADMIN_PASSWORD ? '' : `  password: ${password}  (shown once — change it after first login)`}`);
  }
  return { created };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await connectDb();
  await seed({ reset: process.argv.includes('--reset') });
  await disconnectDb();
}
