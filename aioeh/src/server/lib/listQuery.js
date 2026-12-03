// @ts-check
/**
 * Consistent list endpoints: ?page=&limit=&sort=&q= plus whitelisted filters.
 * Sort fields and filters are whitelisted per resource; search terms are regex-escaped; limits are capped.
 */
import { z } from 'zod';

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param {{ sort?: string[], defaultSort?: string, filters?: Record<string, import('zod').ZodType>, maxLimit?: number, defaultLimit?: number }} o
 */
export function listQuery({ sort = ['createdAt', 'updatedAt'], defaultSort = '-createdAt', filters = {}, maxLimit = 100, defaultLimit = 25 } = {}) {
  const sorts = sort.flatMap((f) => [f, `-${f}`]);
  return z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
    sort: z.enum(/** @type {[string, ...string[]]} */ (sorts.length ? sorts : ['-createdAt'])).default(/** @type {any} */ (defaultSort)),
    q: z.string().trim().max(100).optional(),
    ...Object.fromEntries(Object.entries(filters).map(([k, s]) => [k, s.optional()])),
  });
}

/** Boolean query filter that accepts "true"/"false". */
export const boolParam = z.enum(['true', 'false']).transform((v) => v === 'true');
export const strParam = (max = 80) => z.string().trim().min(1).max(max);
export const dateParam = z.coerce.date();

/** `{ $or: [...] }` case-insensitive contains-search across fields (null when no term). */
export const searchFilter = (q, fields) => (q ? { $or: fields.map((f) => ({ [f]: new RegExp(escapeRegex(q), 'i') })) } : {});

export const sortSpec = (sort) => (sort ? { [sort.replace(/^-/, '')]: sort.startsWith('-') ? -1 : 1, _id: -1 } : { _id: -1 });

/**
 * @param {import('mongoose').Model<any>} Model
 * @param {{ filter?: object, sort?: string, page: number, limit: number, projection?: object, populate?: any, map?: (d: any) => any }} o
 */
export async function paginate(Model, { filter = {}, sort, page, limit, projection, populate, map = (d) => d }) {
  let query = Model.find(filter, projection).sort(sortSpec(sort)).skip((page - 1) * limit).limit(limit).lean();
  if (populate) query = query.populate(populate);
  const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);
  return { data: items.map((d) => map({ ...d, id: String(d._id) })), meta: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) } };
}
