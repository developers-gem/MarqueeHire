// @ts-check
import { Page, BlogPost as Post, Gallery, Testimonial, FAQ as Faq, Job, Form, Menu, TeamMember, CaseStudy, Product, ProductCategory as Category, Service } from '../models/index.js';
import { withMedia, mediaRefs } from './media.js';
import { categoryCards, productCards } from './catalogue.js';
import { getSetting, getSeoSettings } from './settings.js';
import { notFound } from '../lib/errors.js';
import { sanitizeHtml, sanitizeEmbed, stripTags } from '../lib/html.js';
import { cached } from '../lib/cache.js';
import { config } from '../config.js';
import { videoEmbedUrl, blockSchemas, sectionSettingsSchema } from '#shared/blocks';
import { logger } from '../lib/logger.js';

const LIVE = { status: 'published' };
const livePosts = () => ({ $or: [{ status: 'published' }, { status: 'scheduled', publishedAt: { $lte: new Date() } }], publishedAt: { $lte: new Date() } });

export const normPath = (p = '/') => {
  let x = String(p).split('?')[0];
  try { x = decodeURIComponent(x); } catch { /* keep */ }
  x = x.replace(/\/{2,}/g, '/');
  if (!x.startsWith('/')) x = `/${x}`;
  if (!x.endsWith('/') && !/\.[a-z0-9]+$/i.test(x)) x += '/';
  return x;
};

// ---------------------------------------------------------------- cards
export const postCard = (p, R) => ({ id: p._id, slug: p.slug, title: p.title, excerpt: p.excerpt, href: `/news/${p.slug}/`, image: R(p.image, p.title), publishedAt: p.publishedAt, category: p.category });
export const albumCard = (g, R) => ({ id: g._id, slug: g.slug, title: g.title, href: `/gallery/${g.slug}/`, eventType: g.eventType, count: g.images?.length || 0, cover: R(g.cover || g.images?.[0]?.media, g.title) });
export const testimonialCard = (t) => ({ id: t._id, author: t.author, headline: t.headline, quote: t.quote, eventType: t.eventType, location: t.location });
export const jobCard = (j) => ({ id: j._id, slug: j.slug, title: j.title, location: j.location, type: j.type, summary: j.summary, href: `/careers/${j.slug}/`, postedAt: j.postedAt });
export const teamCard = (m, R, showContact) => ({ id: m._id, name: m.name, role: m.role, bio: m.bio, photo: R(m.photo, m.name), ...(showContact ? { phone: m.phone, email: m.email } : {}) });
export const caseCard = (c, R) => ({ id: c._id, slug: c.slug, title: c.title, href: `/real-events/${c.slug}/`, eventType: c.eventType, location: c.location, guests: c.guests, eventDate: c.eventDate, summary: c.summary, cover: R(c.cover || c.gallery?.[0], c.title) });

// ---------------------------------------------------------------- collections
export async function testimonialItems({ eventType, featured, limit = 100 } = {}) {
  const f = { ...LIVE, ...(eventType ? { eventType: String(eventType) } : {}) };
  let items = await Testimonial.find(f).sort(featured ? { featured: -1, order: 1 } : { order: 1 }).lean();
  if (featured) items = [...items.filter((t) => t.quote.length < 700), ...items.filter((t) => t.quote.length >= 700)];
  return items.slice(0, limit).map(testimonialCard);
}
export const listTestimonials = (o) => testimonialItems(o);

export async function postItems(R, { page = 1, limit = 12, category } = {}) {
  const f = { ...livePosts(), ...(category ? { category: String(category) } : {}) };
  const total = await Post.countDocuments(f);
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(Math.max(1, page), pages);
  const docs = await Post.find(f).sort({ publishedAt: -1 }).skip((p - 1) * limit).limit(limit).lean();
  return { items: docs.map((d) => postCard(d, R)), meta: { total, page: p, pages, limit } };
}
export const listPosts = (o) => withMedia((R) => postItems(R, o));

export async function getPost(slug, { previewId } = {}) {
  // a preview token unlocks drafts of exactly one entity (the one it was issued for)
  const p = await Post.findOne({ slug: String(slug), ...(previewId ? {} : livePosts()) }).lean();
  if (!p || (previewId && p._id !== previewId && !(await Post.exists({ _id: p._id, ...livePosts() })))) throw notFound('Article');
  const all = await Post.find(livePosts(), { slug: 1, title: 1, excerpt: 1, image: 1, publishedAt: 1, category: 1 }).sort({ publishedAt: -1 }).lean();
  const i = all.findIndex((x) => x._id === p._id);
  return withMedia((R) => ({
    ...postCard(p, R), html: sanitizeHtml(p.html), gallery: mediaRefs(p.gallery, p.title), updatedAt: p.updatedAt, wordCount: p.wordCount,
    seo: { ...(p.seo || {}), ogImage: R(p.seo?.ogImage) }, status: p.status,
    newer: i > 0 ? postCard(all[i - 1], R) : null, older: i >= 0 && i < all.length - 1 ? postCard(all[i + 1], R) : null,
    related: all.filter((x) => x._id !== p._id).slice(0, 3).map((x) => postCard(x, R)),
    breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'News', href: '/news/' }, { label: p.title, href: `/news/${p.slug}/` }],
  }));
}

const galleryCards = async (R) => (await Gallery.find(LIVE).sort({ order: 1 }).lean()).map((g) => albumCard(g, R));
export const listGalleries = () => withMedia(galleryCards);
export async function getGallery(slug) {
  const g = await Gallery.findOne({ ...LIVE, slug: String(slug) }).lean();
  if (!g) throw notFound('Gallery');
  return withMedia(async (R) => ({
    ...albumCard(g, R), description: g.description, seo: { ...(g.seo || {}), ogImage: R(g.seo?.ogImage) },
    images: (g.images || []).map((i) => R(i.media, i.caption || `${g.title} — All in One Event Hire`)),
    others: (await galleryCards(R)).filter((x) => x.slug !== g.slug),
    breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'Gallery', href: '/gallery/' }, { label: g.title, href: `/gallery/${g.slug}/` }],
  }));
}

export const listJobs = async () => (await Job.find(LIVE).sort({ postedAt: -1 }).lean()).map(jobCard);
export async function getJob(slug) {
  const j = await Job.findOne({ ...LIVE, slug: String(slug) }).lean();
  if (!j) throw notFound('Job');
  return { ...jobCard(j), html: sanitizeHtml(j.html), seo: j.seo || {}, breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'Careers', href: '/careers/' }, { label: j.title, href: `/careers/${j.slug}/` }] };
}

export const listFaqs = async (group) =>
  (await Faq.find({ ...LIVE, ...(group ? { group: String(group) } : {}) }).sort({ group: 1, order: 1 }).lean()).map((f) => ({ id: f._id, question: f.question, answer: sanitizeHtml(f.answer), group: f.group }));

export const listTeam = (ids = [], showContact = false) =>
  withMedia(async (R) => {
    const docs = await TeamMember.find({ active: true, ...(ids.length ? { _id: { $in: ids.map(String) } } : {}) }).sort({ order: 1 }).lean();
    return (ids.length ? ids.map((id) => docs.find((d) => d._id === id)).filter(Boolean) : docs).map((m) => teamCard(m, R, showContact));
  });

async function caseItems(R, { slugs = [], eventType, limit = 12 } = {}) {
  const f = { ...LIVE, ...(eventType ? { eventType: String(eventType) } : {}), ...(slugs.length ? { slug: { $in: slugs.map(String) } } : {}) };
  let docs = await CaseStudy.find(f).sort({ createdAt: -1 }).limit(slugs.length ? 50 : limit).lean();
  if (slugs.length) docs = slugs.map((s) => docs.find((d) => d.slug === s)).filter(Boolean);
  return docs.slice(0, limit).map((c) => caseCard(c, R));
}
export const listCaseStudies = (o) => withMedia((R) => caseItems(R, o));
export async function getCaseStudy(slug, { previewId } = {}) {
  // a preview token unlocks drafts of exactly one entity (the one it was issued for)
  const c = await CaseStudy.findOne({ slug: String(slug), ...(previewId ? {} : LIVE) }).lean();
  if (!c || (previewId && c._id !== previewId && !(await CaseStudy.exists({ _id: c._id, ...LIVE })))) throw notFound('Case study');
  return withMedia(async (R) => ({
    ...caseCard(c, R), body: sanitizeHtml(c.body), gallery: mediaRefs(c.gallery, c.title), quote: c.quote, quoteAuthor: c.quoteAuthor,
    seo: { ...(c.seo || {}), ogImage: R(c.seo?.ogImage) }, status: c.status,
    others: (await caseItems(R, { limit: 4 })).filter((x) => x.slug !== c.slug).slice(0, 3),
    breadcrumbs: [{ label: 'Home', href: '/' }, { label: 'Real events', href: '/real-events/' }, { label: c.title, href: `/real-events/${c.slug}/` }],
  }));
}

export async function publicForm(key) {
  const f = await Form.findOne({ key: String(key) }).lean();
  if (!f) throw notFound('Form');
  return { key: f.key, name: f.name, submitLabel: f.submitLabel, successTitle: f.successTitle, successMessage: f.successMessage, steps: f.steps }; // internal recipients never exposed
}

// ---------------------------------------------------------------- section hydration
/** Each resolver turns stored section data into render-ready data (media placeholders resolved afterwards). */
const RESOLVERS = {
  hero: (d, R) => ({ ...d, media: R(d.media), slides: d.slides?.length ? mediaRefs(d.slides) : undefined, video: R(d.video) }),
  pageHeader: (d, R) => ({ ...d, media: R(d.media) }),
  intro: (d, R) => ({ ...d, body: sanitizeHtml(d.body), media: R(d.media), secondaryMedia: R(d.secondaryMedia) }),
  mediaText: (d, R) => ({ ...d, body: sanitizeHtml(d.body), media: R(d.media) }),
  fullWidthImage: (d, R) => ({ ...d, media: R(d.media) }),
  video: (d, R) => ({ ...d, embedUrl: d.source === 'url' ? videoEmbedUrl(d.url) : null, file: d.source === 'upload' ? R(d.file) : null, poster: R(d.poster) }),
  serviceGrid: async (d, R) => {
    if (d.source !== 'services') return { ...d, items: d.items.map((i) => ({ ...i, media: R(i.media, i.title) })) };
    const svc = await Service.find({ status: 'published', ...(d.featuredOnly ? { featured: true } : {}) }).sort({ order: 1, name: 1 }).limit(12).lean();
    return { ...d, items: svc.map((s) => ({ title: s.name, text: s.summary, href: s.href || '/', media: R(s.image, s.name) })) };
  },
  categoryShowcase: async (d, R) => ({ ...d, items: (await categoryCards(R)).slice(0, d.limit) }),
  productShowcase: async (d, R) => ({
    ...d,
    items: (await productCards(R, { slugs: d.source === 'slugs' ? d.slugs : undefined, category: d.source === 'category' ? d.category : undefined, kind: d.source === 'packages' ? 'package' : undefined, limit: d.limit, sort: d.source === 'slugs' ? 'featured' : 'price-asc' }).catch(() => ({ items: [] }))).items,
  }),
  photoMosaic: (d) => ({ ...d, images: mediaRefs(d.images) }),
  stats: (d) => d,
  testimonials: async (d) => ({ ...d, items: await testimonialItems({ eventType: d.eventType, featured: true, limit: d.limit }) }),
  team: async (d, R) => ({ ...d, items: (await TeamMember.find({ active: true, ...(d.members.length ? { _id: { $in: d.members } } : {}) }).sort({ order: 1 }).lean()).map((m) => teamCard(m, R, d.showContact)) }),
  caseStudies: async (d, R) => ({ ...d, items: await caseItems(R, { slugs: d.slugs, eventType: d.eventType, limit: d.limit }) }),
  galleryShowcase: async (d, R) => {
    const all = await galleryCards(R);
    const items = d.slugs.length ? d.slugs.map((s) => all.find((g) => g.slug === s)).filter(Boolean) : all;
    return { ...d, items: items.slice(0, d.limit) };
  },
  latestPosts: async (d, R) => {
    if (d.slugs.length) {
      const docs = await Post.find({ ...livePosts(), slug: { $in: d.slugs } }).lean();
      const pinned = d.slugs.map((s) => docs.find((x) => x.slug === s)).filter(Boolean).map((p) => postCard(p, R));
      if (pinned.length) return { ...d, items: pinned.slice(0, d.limit) };
    }
    return { ...d, items: (await postItems(R, { limit: d.limit })).items };
  },
  ctaBanner: (d, R) => ({ ...d, media: R(d.media) }),
  richText: (d) => ({ ...d, html: sanitizeHtml(d.html) }),
  customHtml: (d) => ({ ...d, html: sanitizeEmbed(d.html) }),
  faq: async (d) => ({ ...d, items: await listFaqs(d.group) }),
  form: async (d) => ({ ...d, form: await publicForm(d.formKey).catch(() => null) }),
  imageGrid: (d) => ({ ...d, images: mediaRefs(d.images) }),
  jobList: async (d) => ({ ...d, items: await listJobs() }),
};
export async function hydrateBlocks(blocks = [], R) {
  const visible = blocks.filter((b) => b && b.enabled !== false && blockSchemas[b.type]);
  const out = await Promise.all(
    visible.map(async (b) => {
      // re-apply the contract (defaults) so content saved by older versions always renders
      const data = blockSchemas[b.type].safeParse(b.data);
      if (!data.success) { logger.warn({ block: b.id, type: b.type }, 'skipping invalid section'); return null; }
      const settings = sectionSettingsSchema.parse(b.settings || {});
      return { id: b.id, type: b.type, settings: { ...settings, backgroundImage: R(settings.backgroundImage) }, data: await (RESOLVERS[b.type] || ((d) => d))(data.data, R) };
    }),
  );
  return out.filter(Boolean);
}

export async function breadcrumbsFor(path, title) {
  const crumbs = [{ label: 'Home', href: '/' }];
  if (path === '/') return crumbs;
  const segs = path.split('/').filter(Boolean);
  const parents = segs.slice(0, -1).map((_, i) => `/${segs.slice(0, i + 1).join('/')}/`);
  const docs = parents.length ? await Page.find({ 'published.path': { $in: parents }, status: 'published' }, { published: 1 }).lean() : [];
  for (const p of parents) { const d = docs.find((x) => x.published?.path === p); if (d) crumbs.push({ label: d.published.title, href: p }); }
  crumbs.push({ label: title, href: path });
  return crumbs;
}

/** Published snapshot by default; `preview: true` renders the current draft (admin preview tokens only). */
export async function getPageByPath(rawPath, { preview = false } = {}) {
  const path = normPath(rawPath);
  // live URL = published snapshot path; drafts (incl. path changes) are only visible with a preview token
  const doc = preview ? await Page.findOne({ path }).lean() : await Page.findOne({ status: 'published', 'published.path': path }).lean();
  if (!doc) throw notFound('Page');
  const src = preview ? { ...doc, path: doc.path } : doc.published;
  if (!src) throw notFound('Page');
  const seo = src.seo || {};
  return withMedia(async (R) => ({
    id: doc._id, path: src.path, title: src.title, template: src.template, noindex: Boolean(seo.noindex), updatedAt: preview ? doc.updatedAt : src.publishedAt,
    preview, status: doc.status, dirty: doc.dirty,
    seo: { ...seo, ogImage: R(seo.ogImage) },
    breadcrumbs: await breadcrumbsFor(src.path, src.title),
    blocks: await hydrateBlocks(src.blocks, R),
    footerBlocks: await hydrateBlocks(src.footerBlocks, R),
  }));
}

// ---------------------------------------------------------------- bootstrap (layout data)
const getMenu = (key) => cached(`menu:${key}`, 15_000, async () => (await Menu.findById(key).lean())?.items || []);

async function hydrateMenu(items, R) {
  const cats = await categoryCards(R);
  return items.map((it) => ({
    ...it,
    children: it.children?.length ? it.children : undefined,
    mega: it.mega && {
      ...it.mega,
      feature: it.mega.feature && { ...it.mega.feature, media: R(it.mega.feature.media) },
      columns: (it.mega.columns || []).map((c) =>
        c.source === 'categories'
          ? { title: c.title, items: (c.slugs || []).map((s) => cats.find((x) => x.slug === s)).filter(Boolean).map((x) => ({ label: x.name, href: x.href, description: `${x.count} items` })) }
          : { title: c.title, items: c.items || [] },
      ),
    },
  }));
}

export async function bootstrap() {
  const keys = ['site', 'header', 'footer', 'announcement', 'commerce', 'payments', 'tracking', 'consent'];
  const s = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await getSetting(k)])));
  const seo = await getSeoSettings();
  const [header, footer, legal] = await Promise.all(['header', 'footer', 'legal'].map(getMenu));
  const now = new Date().toISOString();
  const a = s.announcement;
  const showAnnouncement = a?.enabled && a.text && (!a.startsAt || a.startsAt <= now) && (!a.endsAt || a.endsAt >= now);
  return withMedia(async (R) => ({
    site: { ...s.site, defaultOgImage: R(s.site.defaultOgImage) },
    header: s.header, footer: s.footer,
    announcement: showAnnouncement ? { text: a.text, link: a.link?.href ? a.link : null } : null,
    menus: { header: await hydrateMenu(header, R), footer, legal },
    commerce: { vatRate: s.commerce.vatRate, currency: 'EUR', leadTimeHours: s.commerce.leadTimeHours, rentalPeriodHours: s.commerce.rentalPeriodHours, maxOnlineHireDays: s.commerce.maxOnlineHireDays, blackoutDates: s.commerce.blackoutDates || [], deliveryEnabled: s.commerce.deliveryEnabled, deliveryPricing: s.commerce.deliveryPricing, deliveryNote: s.commerce.deliveryNote, minOrderExVatCents: s.commerce.minOrderExVatCents || 0, onlinePaymentMode: s.commerce.onlinePaymentMode, depositPct: s.commerce.depositPct, orderTerms: s.commerce.orderTerms || [], collectionAddress: s.commerce.collectionAddress },
    payments: { enabled: Boolean(s.payments.enabled) && config.PAYMENT_PROVIDER !== 'none', minAmountCents: s.payments.minAmountCents, maxAmountCents: s.payments.maxAmountCents, referenceHint: s.payments.referenceHint },
    seoDefaults: { titleTemplate: seo.titleTemplate, defaultTitle: seo.defaultTitle, defaultDescription: seo.defaultDescription, defaultOgImage: R(seo.defaultOgImage), twitterHandle: seo.twitterHandle, verification: seo.verification || {}, organization: seo.organization || {} },
    tracking: s.tracking, consent: s.consent,
  }));
}

// ---------------------------------------------------------------- search
const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export async function search(q, limit = 30) {
  const terms = String(q || '').toLowerCase().split(/\s+/).filter((t) => t.length > 1).slice(0, 6);
  if (!terms.length) return { query: q, total: 0, items: [] };
  const all = (fields) => ({ $and: terms.map((t) => ({ $or: fields.map((f) => ({ [f]: new RegExp(esc(t), 'i') })) })) });
  const score = (title, text) => terms.reduce((s, t) => s + (title.toLowerCase().includes(t) ? 5 : 0) + (text.toLowerCase().includes(t) ? 1 : 0), 0);
  return withMedia(async (R) => {
    const [pages, products, posts] = await Promise.all([
      Page.find({ status: 'published', 'published.seo.noindex': { $ne: true } }, { published: 1 }).lean(),
      Product.find({ ...LIVE, ...all(['name', 'highlights', 'description', 'sku']) }).limit(60).lean(),
      Post.find({ ...livePosts(), ...all(['title', 'excerpt', 'html']) }).limit(60).lean(),
    ]);
    const results = [];
    for (const p of pages) {
      const text = JSON.stringify(p.published.blocks.map((b) => b.data)).replace(/"[a-zA-Z]+":/g, ' ');
      if (terms.every((t) => `${p.published.title} ${text}`.toLowerCase().includes(t))) results.push({ type: 'Page', title: p.published.title, href: p.published.path, excerpt: p.published.seo?.description || '', image: R(p.published.seo?.ogImage), score: score(p.published.title, text) + 2 });
    }
    for (const p of products) results.push({ type: 'Product', title: p.name, href: `/product/${p.slug}/`, excerpt: (p.highlights || []).join(' · '), image: R(p.image, p.name), score: score(p.name, `${p.highlights} ${p.description}`) });
    for (const p of posts) results.push({ type: 'News', title: p.title, href: `/news/${p.slug}/`, excerpt: p.excerpt, image: R(p.image, p.title), score: score(p.title, stripTags(p.html)) - 1 });
    results.sort((a, b) => b.score - a.score);
    return { query: q, total: results.length, items: results.slice(0, limit).map(({ score: _s, ...r }) => r) };
  });
}

// ---------------------------------------------------------------- sitemap / robots
export async function sitemapEntries() {
  const site = config.SITE_URL.replace(/\/$/, '');
  const [pages, cats, products, galleries, posts, jobs, cases] = await Promise.all([
    Page.find({ status: 'published', 'published.seo.noindex': { $ne: true } }, { 'published.path': 1, 'published.publishedAt': 1, 'published.template': 1 }).lean(),
    Category.find(LIVE, { slug: 1, updatedAt: 1, 'seo.noindex': 1 }).lean(),
    Product.find({ ...LIVE, 'seo.noindex': { $ne: true } }, { slug: 1, images: 1, name: 1, updatedAt: 1 }).lean(),
    Gallery.find({ ...LIVE, 'seo.noindex': { $ne: true } }, { slug: 1, images: 1, title: 1, updatedAt: 1 }).lean(),
    Post.find({ ...livePosts(), 'seo.noindex': { $ne: true } }, { slug: 1, updatedAt: 1 }).lean(),
    Job.find(LIVE, { slug: 1, updatedAt: 1 }).lean(),
    CaseStudy.find({ ...LIVE, 'seo.noindex': { $ne: true } }, { slug: 1, updatedAt: 1 }).lean(),
  ]);
  return withMedia((R) => [
    ...pages.map((p) => ({ loc: site + p.published.path, lastmod: p.published?.publishedAt, priority: p.published.path === '/' ? '1.0' : p.published.template === 'landing' ? '0.9' : '0.6' })),
    ...cats.filter((c) => !c.seo?.noindex).map((c) => ({ loc: `${site}/product-hire/${c.slug}/`, lastmod: c.updatedAt, priority: '0.7' })),
    ...products.map((p) => ({ loc: `${site}/product/${p.slug}/`, lastmod: p.updatedAt, priority: '0.5', images: mediaRefs([p.image].filter(Boolean), p.name) })),
    ...galleries.map((g) => ({ loc: `${site}/gallery/${g.slug}/`, lastmod: g.updatedAt, priority: '0.6', images: mediaRefs((g.images || []).slice(0, 20).map((i) => i.media), g.title) })),
    ...posts.map((p) => ({ loc: `${site}/news/${p.slug}/`, lastmod: p.updatedAt, priority: '0.4' })),
    ...cases.map((c) => ({ loc: `${site}/real-events/${c.slug}/`, lastmod: c.updatedAt, priority: '0.5' })),
    ...jobs.map((j) => ({ loc: `${site}/careers/${j.slug}/`, lastmod: j.updatedAt, priority: '0.3' })),
  ]);
}

const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export async function sitemapXml() {
  const site = config.SITE_URL.replace(/\/$/, '');
  const urls = (await sitemapEntries()).map((u) =>
    ['<url>', `<loc>${xesc(u.loc)}</loc>`, u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString().slice(0, 10)}</lastmod>` : '', `<priority>${u.priority}</priority>`,
      ...(u.images || []).map((i) => `<image:image><image:loc>${xesc(i.src.startsWith('http') ? i.src : site + i.src)}</image:loc></image:image>`), '</url>'].join(''));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;
}

export async function robotsTxt() {
  const site = config.SITE_URL.replace(/\/$/, '');
  const seo = await getSeoSettings();
  if (seo.allowIndexing === false) return 'User-agent: *\nDisallow: /\n';
  const disallow = ['/basket/', '/checkout/', '/order/', '/pay-online/confirmation/', '/search', '/api/', '/__preview', '/receive-an-estimate/thank-you/'];
  // only well-formed directives from the CMS are emitted
  const extra = String(seo.robotsExtra || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => /^(allow|disallow|crawl-delay):\s*\S{1,200}$/i.test(l));
  return `User-agent: *\n${[...disallow.map((d) => `Disallow: ${d}`), ...extra].join('\n')}\n\nSitemap: ${site}/sitemap.xml\n`;
}

/** Published services, ordered (feeds service cards and GET /api/v1/public/services). */
export const listServices = ({ featured } = {}) => withMedia(async (R) =>
  (await Service.find({ status: 'published', ...(featured ? { featured: true } : {}) }).sort({ order: 1, name: 1 }).lean())
    .map((s) => ({ id: s._id, name: s.name, slug: s.slug, summary: s.summary, icon: s.icon, href: s.href, featured: s.featured, eventTypes: s.eventTypes, image: R(s.image) })));

export async function htmlSitemap() {
  const [pages, cats, galleries, posts, jobs, cases] = await Promise.all([
    Page.find({ status: 'published', 'published.seo.noindex': { $ne: true } }, { 'published.path': 1, 'published.title': 1 }).sort({ 'published.path': 1 }).lean(),
    Category.find(LIVE).sort({ order: 1 }).lean(), Gallery.find(LIVE).sort({ order: 1 }).lean(),
    Post.find(livePosts(), { slug: 1, title: 1 }).sort({ publishedAt: -1 }).lean(), Job.find(LIVE).lean(), CaseStudy.find(LIVE).lean(),
  ]);
  return {
    pages: pages.map((p) => ({ title: p.published.title, href: p.published.path })),
    categories: cats.map((c) => ({ title: c.name, href: `/product-hire/${c.slug}/` })),
    galleries: galleries.map((g) => ({ title: g.title, href: `/gallery/${g.slug}/` })),
    caseStudies: cases.map((c) => ({ title: c.title, href: `/real-events/${c.slug}/` })),
    posts: posts.map((p) => ({ title: p.title, href: `/news/${p.slug}/` })),
    jobs: jobs.map((j) => ({ title: j.title, href: `/careers/${j.slug}/` })),
  };
}
