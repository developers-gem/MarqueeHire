// @ts-check
/** Media library operations: secure uploads, external videos, metadata, replace-in-place and usage-guarded delete. */
import { uploads } from '../http/middleware.js';
import { Media, MediaUsage, newId } from '../models/index.js';
import { AppError, notFound, unprocessable } from '../lib/errors.js';
import { mediaStore, removeStored, IMAGE_TYPES, VIDEO_TYPES, DOC_TYPES } from './mediaStore.js';
import { toPublicMedia } from './media.js';
import { contentChanged } from './publish.js';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';
import { escapeRegex } from '../lib/listQuery.js';
import { videoEmbedUrl } from '#shared/blocks';

const ALLOWED = [...IMAGE_TYPES, ...VIDEO_TYPES, ...DOC_TYPES];
/**
 * Secure upload pipeline: memory storage (nothing touches disk before validation), MIME allow-list (SVG/HTML/scripts
 * blocked), per-type size limits, max 20 files; then content sniffing / re-encoding in mediaStore (disguised files
 * rejected, EXIF stripped). Stored names are generated ids — never the client's filename.
 */
export const uploader = uploads({
  limits: { fileSize: config.MAX_VIDEO_MB * 1024 * 1024, files: 20, fields: 10, fieldSize: 1024 },
  fileFilter: (req, file, cb) => (ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(new AppError(415, 'unsupported_type', `${file.originalname.slice(0, 80)}: only JPG, PNG, WebP, AVIF, GIF, HEIC, MP4, WebM, MOV and PDF files are allowed (SVG is blocked for security)`))),
});
const checkSize = (f) => {
  if (IMAGE_TYPES.includes(f.mimetype) && f.size > config.MAX_UPLOAD_MB * 1024 * 1024) throw new AppError(413, 'too_large', `${f.originalname} is larger than ${config.MAX_UPLOAD_MB} MB`);
  if (DOC_TYPES.includes(f.mimetype) && f.size > config.MAX_UPLOAD_MB * 1024 * 1024) throw new AppError(413, 'too_large', `${f.originalname} is larger than ${config.MAX_UPLOAD_MB} MB`);
};
export const folderName = (v) => String(v || 'uploads').toLowerCase().replace(/[^a-z0-9/-]+/g, '-').replace(/\/{2,}/g, '/').replace(/^[-/]+|[-/]+$/g, '').slice(0, 60) || 'uploads';
const safeName = (n) => String(n || 'file').replace(/[^\w.\- ()]+/g, '_').slice(0, 200);

export async function view(docs) {
  const counts = await MediaUsage.aggregate([{ $match: { media: { $in: docs.map((d) => d._id) } } }, { $group: { _id: '$media', n: { $sum: 1 } } }]);
  const map = new Map(counts.map((c) => [c._id, c.n]));
  return docs.map((d) => ({ ...toPublicMedia(d), description: d.description, folder: d.folder, tags: d.tags, bytes: d.bytes, format: d.format, mime: d.mime, originalName: d.originalName, url: d.url, createdAt: d.createdAt, updatedAt: d.updatedAt, usageCount: map.get(d._id) || 0 }));
}

export async function list(q) {
  const f = {};
  if (q.q) f.$or = ['title', 'alt', 'description', 'originalName', '_id', 'tags'].map((k) => ({ [k]: new RegExp(escapeRegex(q.q), 'i') }));
  if (q.kind) f.kind = q.kind;
  if (q.folder) f.folder = q.folder;
  if (q.unused) f._id = { $nin: await MediaUsage.distinct('media') };
  const sort = { newest: { createdAt: -1, _id: 1 }, oldest: { createdAt: 1, _id: 1 }, largest: { bytes: -1, _id: 1 }, name: { title: 1, _id: 1 } }[q.sort];
  const [docs, total] = await Promise.all([Media.find(f).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit).lean(), Media.countDocuments(f)]);
  return { data: await view(docs), meta: { total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), limit: q.limit } };
}

export const folders = async () => (await Media.aggregate([{ $group: { _id: '$folder', n: { $sum: 1 } } }, { $sort: { _id: 1 } }])).map((r) => ({ folder: r._id, count: r.n }));

export async function get(id) {
  const d = await Media.findById(id).lean();
  if (!d) throw notFound('Media');
  const usage = await MediaUsage.find({ media: d._id }).lean();
  return { ...(await view([d]))[0], usage: usage.map((u) => ({ entityType: u.entityType, entityId: u.entityId, label: u.label })) };
}

export async function upload(user, files, folderInput) {
  const folder = folderName(folderInput);
  const created = [];
  const failed = [];
  for (const f of files) {
    try {
      checkSize(f);
      const id = newId('m');
      const stored = await mediaStore().store(f, { id, version: 1, folder });
      const title = safeName(f.originalname).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 120);
      created.push((await Media.create({ _id: id, ...stored, originalName: safeName(f.originalname), title, alt: '', folder, createdBy: user.id, updatedBy: user.id })).toObject());
    } catch (e) {
      if (!e?.status || e.status >= 500) logger.error({ err: e, file: safeName(f.originalname), provider: config.MEDIA_PROVIDER }, 'Media upload failed');
      failed.push({ file: safeName(f.originalname), message: e.status && e.status < 500 ? e.message : 'Could not process this file' });
    }
  }
  return { created: await view(created), failed, folder };
}

export async function addExternal(user, b) {
  if (!videoEmbedUrl(b.url)) throw unprocessable('Unsupported video', [{ path: 'url', message: 'Use a YouTube or Vimeo link' }]);
  const doc = await Media.create({ _id: newId('m'), kind: 'external-video', provider: 'external', url: b.url, title: b.title || 'Video', folder: folderName(b.folder || 'videos'), createdBy: user.id, updatedBy: user.id });
  return (await view([doc.toObject()]))[0];
}

export async function update(user, id, b) {
  const before = await Media.findById(id).lean();
  if (!before) throw notFound('Media');
  const set = { ...b, ...(b.folder ? { folder: folderName(b.folder) } : {}), updatedBy: user.id };
  const upd = set.focal === null ? (delete set.focal, { $set: set, $unset: { focal: 1 } }) : { $set: set };
  const d = await Media.findByIdAndUpdate(before._id, upd, { returnDocument: 'after' }).lean();
  contentChanged('media');
  return { before, after: (await view([d]))[0] };
}

/** Replace the file but keep the id — every page using it updates automatically. */
export async function replace(user, id, f) {
  const before = await Media.findById(id).lean();
  if (!before) throw notFound('Media');
  if (!f) throw new AppError(400, 'no_file', 'Choose a file');
  if (before.provider === 'external') throw new AppError(422, 'external', 'External videos cannot be replaced with a file');
  checkSize(f);
  if (before.kind === 'image' && !IMAGE_TYPES.includes(f.mimetype)) throw new AppError(422, 'kind_mismatch', 'Replace an image with another image');
  const version = (before.version || 1) + 1;
  const stored = await mediaStore().store(f, { id: before._id, version, folder: before.folder });
  const d = await Media.findByIdAndUpdate(before._id, { $set: { ...stored, version, originalName: safeName(f.originalname), updatedBy: user.id } }, { returnDocument: 'after' }).lean();
  await removeStored(before).catch((err) => logger.warn({ err, mediaId: before._id, provider: before.provider, publicId: before.publicId }, 'Failed to remove previous media asset'));
  contentChanged('media');
  return (await view([d]))[0];
}

export async function remove(id) {
  const d = await Media.findById(id).lean();
  if (!d) throw notFound('Media');
  const usage = await MediaUsage.find({ media: d._id }).lean();
  if (usage.length) throw new AppError(409, 'in_use', `Used in ${usage.length} place(s): ${usage.slice(0, 5).map((u) => u.label).join(', ')}. Remove it there first.`, usage.map((u) => ({ entityType: u.entityType, entityId: u.entityId, label: u.label })));
  await Media.deleteOne({ _id: d._id });
  await removeStored(d).catch((err) => logger.warn({ err, mediaId: d._id, provider: d.provider, publicId: d.publicId }, 'Failed to remove stored media asset'));
  contentChanged('media');
  return d;
}
