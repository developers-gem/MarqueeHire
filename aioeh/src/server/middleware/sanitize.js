// @ts-check
/**
 * MongoDB operator-injection protection. Removes keys that start with "$" or contain "." from body, query
 * and params (recursively) before any handler sees them, so `{"email": {"$ne": null}}` can never become a
 * query operator. Defence in depth alongside Zod validation (which rejects non-string values for string fields)
 * and Mongoose strictQuery.
 */
import { logger } from '../lib/logger.js';

const BAD = (k) => k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype';
function clean(v, depth = 0, hits = { n: 0 }) {
  if (depth > 20 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1, hits));
  if (Buffer.isBuffer(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (BAD(k)) { hits.n++; continue; }
    out[k] = clean(x, depth + 1, hits);
  }
  return out;
}

export function sanitizeRequest(req, res, next) {
  const hits = { n: 0 };
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) req.body = clean(req.body, 0, hits);
  // Express 5 exposes req.query as a getter — replace it with the sanitised copy
  const q = clean({ ...req.query }, 0, hits);
  Object.defineProperty(req, 'query', { value: q, writable: true, configurable: true, enumerable: true });
  if (req.params) req.params = clean(req.params, 0, hits);
  if (hits.n) logger.warn({ security: true, action: 'request.sanitized', ip: req.ip, path: req.originalUrl, removed: hits.n }, 'Removed operator keys from request');
  next();
}
