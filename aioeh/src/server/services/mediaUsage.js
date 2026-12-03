// @ts-check
import { Media, MediaUsage } from '../models/index.js';

/** Walks any document and returns every string value (media are referenced by id strings). */
function strings(value, out = new Set()) {
  if (typeof value === 'string') { if (value.length < 80) out.add(value); }
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

/** Recomputes which media a document uses (called after every save of a content entity). */
export async function syncUsage(entityType, entityId, label, doc) {
  const candidates = [...strings(doc)].filter((s) => /^[a-z]+[-_][a-z0-9_-]+$/i.test(s));
  const used = candidates.length ? await Media.find({ _id: { $in: candidates } }, { _id: 1 }).lean() : [];
  await MediaUsage.deleteMany({ entityType, entityId });
  if (used.length) await MediaUsage.insertMany(used.map((m) => ({ media: m._id, entityType, entityId, label })));
  return used.length;
}
export const clearUsage = (entityType, entityId) => MediaUsage.deleteMany({ entityType, entityId });
