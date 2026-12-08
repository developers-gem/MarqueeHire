// @ts-check
/**
 * Media storage providers.
 *  - local (default): images are re-encoded with sharp to optimised WebP masters (max 2400px, EXIF stripped,
 *    orientation fixed); responsive sizes are generated on demand by /media/*?w=… (cached on disk).
 *  - cloudinary: set MEDIA_PROVIDER=cloudinary + CLOUDINARY_URL; uploads go to Cloudinary and the frontend
 *    requests f_auto,q_auto,w_… transformations.
 * Both return the same metadata shape so the rest of the CMS is provider-agnostic.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';

const ROOT = path.join(config.STORAGE_DIR, 'media');
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'image/heic', 'image/heif', 'image/tiff'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const DOC_TYPES = ['application/pdf'];

async function imageMeta(buf) {
  const img = sharp(buf, { failOn: 'error' });
  const meta = await img.metadata();
  if (!meta.width || !meta.height) throw new AppError(422, 'bad_image', 'This file is not a valid image');
  return meta;
}
async function derive(buf) {
  const oriented = await sharp(buf).rotate().toBuffer();
  const { dominant } = await sharp(oriented).stats();
  const blur = await sharp(oriented).resize(16).webp({ quality: 40 }).toBuffer();
  return { dominantColor: `#${[dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`, blurDataUrl: `data:image/webp;base64,${blur.toString('base64')}` };
}

function sniffNonImage(file) {
  const ext = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'application/pdf': 'pdf' }[file.mimetype];
  if (!ext) throw new AppError(415, 'unsupported_type', 'Unsupported file type');
  const head = file.buffer.subarray(0, 12).toString('latin1');
  const sniff = ext === 'pdf' ? head.startsWith('%PDF') : ext === 'webm' ? file.buffer.readUInt32BE(0) === 0x1a45dfa3 : head.slice(4, 8) === 'ftyp';
  if (!sniff) throw new AppError(422, 'bad_file', 'File contents do not match its type');
  return ext;
}

const local = {
  name: 'local',
  /** @param {{buffer: Buffer, mimetype: string, originalname: string}} file @param {{id: string, version: number}} o */
  async store(file, { id, version }) {
    const ym = new Date().toISOString().slice(0, 7).replace('-', '/');
    if (IMAGE_TYPES.includes(file.mimetype)) {
      await imageMeta(file.buffer); // rejects disguised/corrupt files
      const out = await sharp(file.buffer).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
      const rel = `uploads/${ym}/${id}-v${version}.webp`;
      await fs.mkdir(path.join(ROOT, path.dirname(rel)), { recursive: true });
      await fs.writeFile(path.join(ROOT, rel), out.data);
      return { kind: 'image', provider: 'local', file: rel, mime: 'image/webp', format: 'webp', width: out.info.width, height: out.info.height, bytes: out.info.size, ...(await derive(out.data)) };
    }
    const ext = sniffNonImage(file);
    const rel = `uploads/${ym}/${id}-v${version}.${ext}`;
    await fs.mkdir(path.join(ROOT, path.dirname(rel)), { recursive: true });
    await fs.writeFile(path.join(ROOT, rel), file.buffer);
    return { kind: ext === 'pdf' ? 'document' : 'video', provider: 'local', file: rel, mime: file.mimetype, format: ext, bytes: file.buffer.length };
  },
  async remove(doc) {
    if (doc.file?.startsWith('uploads/')) await fs.rm(path.join(ROOT, doc.file), { force: true });
  },
};

let cloudinaryClient = null;
async function cld() {
  if (!cloudinaryClient) {
    if (!config.CLOUDINARY_URL) throw new AppError(500, 'media_config', 'CLOUDINARY_URL is not configured');
    const { v2 } = await import('cloudinary');
    v2.config({ secure: true }); // reads CLOUDINARY_URL from the environment
    cloudinaryClient = v2;
  }
  return cloudinaryClient;
}
const cloudinary = {
  name: 'cloudinary',
  async store(file, { id, version, folder = 'uploads' }) {
    if (IMAGE_TYPES.includes(file.mimetype)) await imageMeta(file.buffer);
    else sniffNonImage(file);
    const c = await cld();
    const r = await new Promise((resolve, reject) =>
      c.uploader.upload_stream({ public_id: `${id}-v${version}`, folder: `aioeh/${folder}`, resource_type: 'auto', overwrite: true, colors: true }, (e, out) => (e ? reject(e) : resolve(out))).end(file.buffer));
    const kind = r.resource_type === 'video' ? 'video' : (r.resource_type === 'raw' || r.format === 'pdf') ? 'document' : 'image';
    const extra = kind === 'image' ? await derive(file.buffer) : {};
    return { kind, provider: 'cloudinary', publicId: r.public_id, url: r.secure_url, mime: file.mimetype, format: r.format, width: r.width, height: r.height, bytes: r.bytes, duration: r.duration, ...extra };
  },
  async remove(doc) {
    if (!doc.publicId) return;
    const c = await cld();
    const resourceType = doc.kind === 'video' ? 'video' : doc.url?.includes('/raw/upload/') ? 'raw' : 'image';
    let res = await c.uploader.destroy(doc.publicId, { resource_type: resourceType, invalidate: true });
    if (doc.kind === 'document' && resourceType === 'image' && res?.result === 'not found') {
      res = await c.uploader.destroy(doc.publicId, { resource_type: 'raw', invalidate: true });
    }
    if (res?.result && res.result !== 'ok' && res.result !== 'not found') {
      throw new Error(`Cloudinary destroy returned "${res.result}" for ${doc.publicId}`);
    }
  },
};

export const mediaStore = () => (config.MEDIA_PROVIDER === 'cloudinary' ? cloudinary : local);
export const removeStored = (doc) => (doc.provider === 'cloudinary' ? cloudinary.remove(doc) : local.remove(doc));
