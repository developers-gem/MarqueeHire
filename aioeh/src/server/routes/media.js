// @ts-check
/**
 * Image delivery with on-the-fly resizing — a local stand-in for Cloudinary's
 * `w_<n>,f_auto,q_auto` transformations (docs/plan/03 §K). Variants are cached on disk.
 */
import { Router as createRouterClass } from '../http/router.js';
const Router = () => new createRouterClass();
import path from 'node:path';
import fs from 'node:fs';
import sharp from 'sharp';
import { config } from '../config.js';

const WIDTHS = [96, 160, 320, 480, 640, 768, 960, 1280, 1600, 1920, 2400];
const MEDIA = path.join(config.STORAGE_DIR, 'media');
const CACHE = path.join(config.STORAGE_DIR, 'cache');

export const mediaRouter = Router();

mediaRouter.get(/^\/(.+)$/, async (req, res, next) => {
  try {
    const rel = path.normalize(decodeURIComponent(req.params[0])).replace(/^(\.\.(\/|\\|$))+/, '');
    const src = path.join(MEDIA, rel);
    if (!src.startsWith(MEDIA + path.sep) || !fs.existsSync(src)) return res.status(404).json({ error: { code: 'not_found', message: 'Media not found' } });
    res.set('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
    if (src.endsWith('.svg')) {
      res.type('image/svg+xml');
      return res.sendFile(src);
    }
    const reqW = Number(req.query.w) || 0;
    const w = reqW ? WIDTHS.find((x) => x >= reqW) || WIDTHS.at(-1) : 0;
    const accept = String(req.headers.accept || '');
    const fmt = req.query.fm === 'jpg' ? 'jpeg' : accept.includes('image/avif') && req.query.fm === 'avif' ? 'avif' : 'webp';
    const q = Math.min(90, Math.max(40, Number(req.query.q) || 72));
    res.set('Vary', 'Accept');
    if (!w && fmt === 'webp' && !req.query.q) return res.type('image/webp').sendFile(src);
    const out = path.join(CACHE, `${rel}.w${w || 'o'}.q${q}.${fmt}`);
    if (fs.existsSync(out)) return res.type(`image/${fmt}`).sendFile(out);
    let img = sharp(src);
    if (w) img = img.resize({ width: w, withoutEnlargement: true });
    const buf = await img.toFormat(fmt, { quality: q }).toBuffer();
    // the disk cache is an optimisation: if it can't be written (full or read-only disk), still serve the image
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const tmp = `${out}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, out);
    } catch (e) {
      req.log?.warn({ err: { message: e.message, code: e.code } }, 'media cache write failed — served without caching');
    }
    res.type(`image/${fmt}`).send(buf);
  } catch (e) {
    next(e);
  }
});
