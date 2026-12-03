// @ts-check
import { ProductCategory as Category, Product } from '../models/index.js';
import { getSetting } from './settings.js';
import { withMedia, mediaRefs } from './media.js';
import { notFound } from '../lib/errors.js';
import { cached } from '../lib/cache.js';
import { incVat } from '#shared/money';
import { PRICING_UNITS, AVAILABILITY, productMode } from '#shared/hire';

const LIVE = { status: 'published' };
export { getSetting };
const vatRate = async () => (await getSetting('commerce')).vatRate ?? 23;

async function categoryCounts() {
  const rows = await Product.aggregate([{ $match: LIVE }, { $unwind: '$categories' }, { $group: { _id: '$categories', n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [r._id, r.n]));
}
export const categoryCard = (c, R, counts) => ({ id: c._id, name: c.name, slug: c.slug, href: `/product-hire/${c.slug}/`, description: c.description, image: R(c.image, `${c.name} for hire`), count: counts.get(c._id) || 0, isPackages: !!c.isPackages });

export async function categoryCards(R) {
  const [cats, counts] = await Promise.all([Category.find(LIVE).sort({ order: 1, name: 1 }).lean(), categoryCounts()]);
  return cats.map((c) => categoryCard(c, R, counts)).filter((c) => c.count > 0);
}
export const listCategories = () => withMedia((R) => categoryCards(R));

export async function getCategory(slug) {
  const c = await Category.findOne({ ...LIVE, slug: String(slug) }).lean();
  if (!c) throw notFound('Category');
  const counts = await categoryCounts();
  return withMedia((R) => ({ ...categoryCard(c, R, counts), seo: { ...(c.seo || {}), ogImage: R(c.seo?.ogImage) } }));
}

export async function productCard(p, R, rate, catMap) {
  const cat = catMap?.get(p.categories?.[0]);
  const mode = productMode(p);
  return {
    id: p._id, slug: p.slug, name: p.name, sku: p.sku, kind: p.kind, href: `/product/${p.slug}/`, image: R(p.image, p.name),
    mode, // order | quote | unavailable
    priceExVatCents: mode === 'order' || p.priceExVatCents > 0 ? p.priceExVatCents : null, priceIncVatCents: p.priceExVatCents > 0 ? incVat(p.priceExVatCents, rate) : null,
    pricingUnit: p.pricingUnit || 'item', pricingUnitLabel: PRICING_UNITS[p.pricingUnit || 'item'].label,
    availability: p.availability || 'available', availabilityLabel: AVAILABILITY[p.availability || 'available'].label, availabilityNote: p.availabilityNote || null,
    // kept for older clients: true when the item can go straight into a priced order
    purchasable: mode === 'order', priceOnRequest: mode !== 'order',
    caseSize: p.caseSize, minQty: p.minQty || 1, maxQty: p.maxQty || null,
    category: cat ? { name: cat.name, slug: cat.slug } : null, highlights: (p.highlights || []).slice(0, 2),
  };
}
const catMap = async () => new Map((await Category.find({}, { name: 1, slug: 1 }).lean()).map((c) => [c._id, c]));

export const SORTS = {
  featured: { order: 1, name: 1 }, 'name-asc': { name: 1 }, 'name-desc': { name: -1 },
  'price-asc': { orderMode: 1, priceExVatCents: 1, name: 1 }, 'price-desc': { priceExVatCents: -1, name: 1 }, newest: { createdAt: -1 },
};
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds the Mongo filter for catalogue queries (category handled separately so facets can ignore it). */
function catalogueFilter({ q, kind, slugs, availability, mode, minPrice, maxPrice }) {
  const f = { ...LIVE };
  if (kind) f.kind = String(kind);
  if (slugs?.length) f.slug = { $in: slugs.map(String) };
  if (availability) f.availability = { $in: String(availability).split(',').filter((a) => a in AVAILABILITY) };
  if (mode === 'order') Object.assign(f, { orderMode: 'online', priceExVatCents: { $gt: 0 }, availability: { $in: ['available', 'limited'] } });
  else if (mode === 'quote') f.$or = [{ orderMode: 'quote' }, { priceExVatCents: { $lte: 0 } }, { availability: 'on_request' }];
  if (minPrice != null || maxPrice != null) f.priceExVatCents = { ...(f.priceExVatCents || {}), ...(minPrice != null ? { $gte: Math.round(minPrice * 100) } : {}), ...(maxPrice != null ? { $lte: Math.round(maxPrice * 100) } : {}) };
  if (q) f.$and = String(q).split(/\s+/).filter(Boolean).slice(0, 6).map((term) => ({ $or: [{ name: new RegExp(esc(term), 'i') }, { highlights: new RegExp(esc(term), 'i') }, { sku: new RegExp(esc(term), 'i') }, { 'specifications.value': new RegExp(esc(term), 'i') }] }));
  return f;
}

/**
 * @param {{category?: string, q?: string, sort?: string, page?: number, limit?: number, kind?: string, slugs?: string[], availability?: string, mode?: string, minPrice?: number, maxPrice?: number, facets?: boolean}} o
 */
export async function productCards(R, { category, q, sort = 'featured', page = 1, limit = 24, kind, slugs, availability, mode, minPrice, maxPrice, facets = false } = {}) {
  const base = catalogueFilter({ q, kind, slugs, availability, mode, minPrice, maxPrice });
  const filter = { ...base };
  let cat = null;
  if (category) {
    cat = await Category.findOne({ slug: String(category) }).lean();
    if (!cat) throw notFound('Category');
    filter.categories = cat._id;
  }
  const total = await Product.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(Math.max(1, page), pages);
  let docs = await Product.find(filter).sort(SORTS[sort] || SORTS.featured).skip(slugs?.length ? 0 : (p - 1) * limit).limit(slugs?.length ? 100 : limit).lean();
  if (slugs?.length) docs = slugs.map((s) => docs.find((d) => d.slug === s)).filter(Boolean).slice(0, limit);
  const [rate, cats] = await Promise.all([vatRate(), catMap()]);
  const out = { items: await Promise.all(docs.map((d) => productCard(d, R, rate, cats))), meta: { total, page: p, pages, limit, sort } };
  if (facets) out.facets = await catalogueFacets(base, cat, cats);
  return out;
}

/** Counts for the filter UI (each facet is computed without its own constraint). */
async function catalogueFacets(base, cat, cats) {
  const scope = (omit) => { const f = { ...base, ...(cat ? { categories: cat._id } : {}) }; for (const k of omit) delete f[k]; return f; };
  const [byCat, byAvail, byMode, price] = await Promise.all([
    Product.aggregate([{ $match: { ...base } }, { $unwind: '$categories' }, { $group: { _id: '$categories', n: { $sum: 1 } } }]),
    Product.aggregate([{ $match: scope(['availability']) }, { $group: { _id: '$availability', n: { $sum: 1 } } }]),
    Product.aggregate([{ $match: scope(['orderMode', '$or']) }, { $group: { _id: { $cond: [{ $and: [{ $eq: ['$orderMode', 'online'] }, { $gt: ['$priceExVatCents', 0] }, { $in: ['$availability', ['available', 'limited']] }] }, 'order', 'quote'] }, n: { $sum: 1 } } }]),
    Product.aggregate([{ $match: { ...scope(['priceExVatCents']), priceExVatCents: { $gt: 0 } } }, { $group: { _id: null, min: { $min: '$priceExVatCents' }, max: { $max: '$priceExVatCents' } } }]),
  ]);
  return {
    categories: byCat.map((c) => ({ slug: cats.get(c._id)?.slug, name: cats.get(c._id)?.name, count: c.n })).filter((c) => c.slug).sort((a, b) => a.name.localeCompare(b.name)),
    availability: Object.keys(AVAILABILITY).map((k) => ({ value: k, label: AVAILABILITY[k].label, count: byAvail.find((x) => x._id === k)?.n || 0 })).filter((x) => x.count),
    mode: ['order', 'quote'].map((k) => ({ value: k, label: k === 'order' ? 'Order online' : 'Price on request', count: byMode.find((x) => x._id === k)?.n || 0 })).filter((x) => x.count),
    price: { minCents: price[0]?.min ?? 0, maxCents: price[0]?.max ?? 0 },
  };
}
export const listProducts = (o) => withMedia((R) => productCards(R, o));

export async function getProduct(slug, { previewId } = {}) {
  // a preview token unlocks drafts of exactly one entity (the one it was issued for)
  const p = await Product.findOne({ slug: String(slug), ...(previewId ? {} : LIVE) }).lean();
  if (!p || (previewId && p._id !== previewId && !(await Product.exists({ _id: p._id, ...LIVE })))) throw notFound('Product');
  const [rate, cats, commerce] = await Promise.all([vatRate(), catMap(), getSetting('commerce')]);
  // related: same primary category first, then products sharing any category, orderable items preferred
  const pool = await Product.find({ ...LIVE, _id: { $ne: p._id }, categories: { $in: p.categories || [] }, availability: { $ne: 'unavailable' } }).sort({ order: 1, name: 1 }).limit(40).lean();
  const primary = p.categories?.[0];
  const relatedDocs = pool.sort((a, b) => Number(b.categories?.includes(primary)) - Number(a.categories?.includes(primary)) || Number(productMode(b) === 'order') - Number(productMode(a) === 'order')).slice(0, 4);
  return withMedia(async (R) => ({
    ...(await productCard(p, R, rate, cats)),
    sku: p.sku, description: p.description, highlights: p.highlights || [], components: p.components || [], variants: p.variants || [],
    specifications: p.specifications || [],
    images: mediaRefs([p.image, ...(p.gallery || [])].filter(Boolean), p.name),
    rentalPeriodHours: commerce.rentalPeriodHours, vatRate: rate,
    categories: (p.categories || []).map((id) => cats.get(id)).filter(Boolean).map((c) => ({ name: c.name, slug: c.slug, href: `/product-hire/${c.slug}/` })),
    related: await Promise.all(relatedDocs.map((d) => productCard(d, R, rate, cats))),
    seo: { ...(p.seo || {}), ogImage: R(p.seo?.ogImage) }, updatedAt: p.updatedAt, status: p.status, terms: commerce.orderTerms || [],
  }));
}
