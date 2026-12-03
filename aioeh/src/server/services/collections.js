// @ts-check
/**
 * Generic content-collection service (services, products, categories, galleries, testimonials, blog, FAQs, team,
 * case studies, careers, redirects): validation against the shared Zod contract, rich-text sanitising, slug
 * uniqueness, publish-right enforcement, media-usage tracking, cache invalidation and preview links.
 */
import { AppError, notFound, unprocessable, zodDetails } from '../lib/errors.js';
import { syncUsage, clearUsage } from './mediaUsage.js';
import { contentChanged } from './publish.js';
import { signPreview } from '../lib/tokens.js';
import { sanitizeHtml } from '../lib/html.js';
import { newId } from '../models/index.js';
import { config } from '../config.js';
import { paginate, searchFilter } from '../lib/listQuery.js';

const RICH_FIELDS = ['description', 'html', 'body', 'answer'];

/**
 * @param {{ key: string, Model: any, schema: import('zod').ZodObject<any>, meta: any, idPrefix: string, previewType?: string, beforeSave?: (data: any, existing: any) => any, afterSave?: (doc: any, user: any, ctx: any) => any }} o
 */
export function collectionService({ key, Model, schema, meta, idPrefix, previewType, beforeSave, afterSave }) {
  const perm = meta.permission;
  const label = (d) => d?.[meta.titleField] || d?._id;
  const hasStatus = 'status' in schema.shape;

  const parse = (body) => {
    // null means "no value" (Mongo stores unset optionals as null) — treat it like an omitted field
    const clean = Object.fromEntries(Object.entries(body && typeof body === 'object' ? body : {}).filter(([, v]) => v !== null));
    const res = schema.safeParse(clean);
    if (!res.success) throw unprocessable('Please fix the highlighted fields', zodDetails(res.error));
    const data = res.data;
    for (const f of RICH_FIELDS) if (typeof data[f] === 'string') data[f] = sanitizeHtml(data[f]);
    for (const [k, v] of Object.entries(data)) if (v === '') data[k] = undefined; // empty optional strings are unset
    return data;
  };
  /** Content managers may save drafts; putting something live (or editing a live item) needs <module>.publish. */
  const ensurePublishRight = (user, before, after) => {
    const publishing = after?.status === 'published' && before?.status !== 'published';
    const editingLive = before?.status === 'published';
    if (hasStatus && (publishing || editingLive) && !user.permissions.includes(`${perm}.publish`)) {
      throw new AppError(403, 'forbidden', 'You can save drafts but need publish permission to put this live');
    }
  };
  const unique = async (data, id) => {
    const field = data.slug ? 'slug' : data.from ? 'from' : null;
    if (!field) return;
    if (await Model.exists({ [field]: data[field], _id: { $ne: id } })) throw unprocessable('Already in use', [{ path: field, message: `This ${field === 'slug' ? 'URL slug' : 'path'} is already used by another ${meta.singular.toLowerCase()}` }]);
  };
  const changed = (doc) => contentChanged(key, meta.publicPath && doc?.slug ? [meta.publicPath(doc)] : []);

  return {
    key, meta, perm, label,
    async list(q, filters) {
      const filter = { ...searchFilter(q.q, meta.search || []) };
      for (const [f, v] of Object.entries(filters)) if (v !== undefined && v !== '') filter[f] = v === 'true' ? true : v === 'false' ? { $ne: true } : String(v);
      const sort = q.sort || (meta.orderable ? 'order' : '-updatedAt');
      return paginate(Model, { filter, sort, page: q.page, limit: q.limit });
    },
    async get(id) {
      const d = await Model.findById(id).lean();
      if (!d) throw notFound(meta.singular);
      return d;
    },
    async create(user, body) {
      const data = parse(body);
      ensurePublishRight(user, null, data);
      await unique(data);
      const ctx = await beforeSave?.(data, null);
      const doc = (await Model.create({ ...data, _id: newId(idPrefix), createdBy: user.id, updatedBy: user.id })).toObject();
      await afterSave?.(doc, user, ctx);
      await syncUsage(key, doc._id, label(doc), doc);
      changed(doc);
      return doc;
    },
    async update(user, id, body) {
      const existing = await Model.findById(id).lean();
      if (!existing) throw notFound(meta.singular);
      const data = parse(body);
      ensurePublishRight(user, existing, data);
      await unique(data, existing._id);
      const ctx = await beforeSave?.(data, existing);
      const unset = Object.fromEntries(Object.keys(schema.shape).filter((k) => data[k] === undefined && existing[k] !== undefined).map((k) => [k, 1]));
      const doc = await Model.findByIdAndUpdate(existing._id, { $set: { ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)), updatedBy: user.id }, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { returnDocument: 'after', runValidators: true }).lean();
      await afterSave?.(doc, user, ctx);
      await syncUsage(key, doc._id, label(doc), doc);
      changed(doc);
      return { before: existing, doc };
    },
    async remove(id) {
      const d = await Model.findByIdAndDelete(id).lean();
      if (!d) throw notFound(meta.singular);
      await clearUsage(key, d._id);
      changed(d);
      return d;
    },
    async duplicate(user, id) {
      const d = await this.get(id);
      const { _id, createdAt, updatedAt, ...rest } = d;
      const copy = { ...rest, _id: newId(idPrefix), createdBy: user.id, updatedBy: user.id };
      if ('status' in copy) copy.status = 'draft';
      if (copy.slug) { let n = 2; while (await Model.exists({ slug: `${d.slug}-copy${n > 2 ? `-${n}` : ''}` })) n++; copy.slug = `${d.slug}-copy${n > 2 ? `-${n}` : ''}`; }
      if (meta.titleField && typeof copy[meta.titleField] === 'string' && meta.titleField !== 'from') copy[meta.titleField] = `${copy[meta.titleField]} (copy)`;
      if (key === 'redirects') { let n = 1; copy.from = `${d.from.replace(/\/$/, '')}-copy/`; while (await Model.exists({ from: copy.from })) copy.from = `${d.from.replace(/\/$/, '')}-copy-${++n}/`; copy.active = false; }
      const doc = (await Model.create(copy)).toObject();
      await syncUsage(key, doc._id, label(doc), doc);
      return doc;
    },
    async reorder(ids) {
      await Model.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: i } } } })));
      contentChanged(key);
    },
    async previewLink(id) {
      if (!previewType) throw notFound('Preview');
      const d = await this.get(id);
      const token = signPreview(previewType, d._id);
      return { token, url: `${config.SITE_URL.replace(/\/$/, '')}${meta.publicPath(d)}?preview=${encodeURIComponent(token)}`, expiresInMinutes: 30 };
    },
    hasPreview: Boolean(previewType),
  };
}
