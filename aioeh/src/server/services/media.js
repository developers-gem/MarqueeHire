// @ts-check
import { Media } from '../models/index.js';
import { videoEmbedUrl } from '#shared/blocks';

/** Public media contract: { id, kind, src, width, height, alt, title, blurDataUrl, dominantColor, focal, provider, embedUrl? } */
export function toPublicMedia(m, altFallback = '') {
  if (!m) return null;
  const src = m.provider === 'local' ? `/media/${m.file}` : m.url;
  return {
    id: m._id, kind: m.kind, provider: m.provider, src, width: m.width, height: m.height, alt: m.alt || altFallback, title: m.title || '',
    blurDataUrl: m.blurDataUrl, dominantColor: m.dominantColor, focal: m.focal?.x != null ? m.focal : null,
    ...(m.kind === 'external-video' ? { embedUrl: videoEmbedUrl(m.url) } : {}),
    ...(m.kind === 'video' ? { duration: m.duration, mime: m.mime } : {}),
  };
}

const MARK = '__media';
/** Placeholder factory used while building a response; resolved in one query by `resolveMediaRefs`. */
export const mediaRef = (id, alt = '') => (id ? { [MARK]: String(id), alt } : null);

const isPlain = (v) => v && typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
function collect(v, out) {
  if (!isPlain(v)) return out;
  if (Array.isArray(v)) { v.forEach((x) => collect(x, out)); return out; }
  if (v[MARK]) { out.add(v[MARK]); return out; }
  Object.values(v).forEach((x) => collect(x, out));
  return out;
}
function replace(v, map) {
  if (!isPlain(v)) return v; // Dates, ObjectIds etc. pass through untouched
  // missing media inside lists (e.g. a deleted gallery image) are dropped rather than left as null holes
  if (Array.isArray(v)) return v.map((x) => [x, replace(x, map)]).filter(([o, r]) => !(o && o[MARK] && r === null)).map(([, r]) => r);
  if (v[MARK]) return map.has(v[MARK]) ? toPublicMedia(map.get(v[MARK]), v.alt) : null;
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = replace(x, map);
  return o;
}
/** Builds a response with media placeholders, then resolves them all with a single query. */
export async function withMedia(build) {
  const draft = await build(mediaRef);
  const ids = [...collect(draft, new Set())];
  const docs = ids.length ? await Media.find({ _id: { $in: ids } }).lean() : [];
  const map = new Map(docs.map((d) => [d._id, d]));
  return replace(draft, map);
}
/** Arrays of media ids → placeholders (drops empties). */
export const mediaRefs = (ids = [], alt = '') => ids.filter(Boolean).map((i) => mediaRef(i, alt));
