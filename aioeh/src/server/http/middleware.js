// @ts-check
/**
 * Native replacements for the generic HTTP middleware the API needs (no Express ecosystem packages):
 * CORS, security headers, Content-Security-Policy, rate limiting and multipart uploads.
 */

/**
 * CORS with an options delegate: `delegate(req, cb)` decides per request; `cb(err)` refuses (→ error handler).
 * Preflights are answered here with 204.
 * @param {(req: any, cb: (err: Error|null, o?: { credentials?: boolean, maxAge?: number, origin?: boolean }) => void) => void} delegate
 */
export function cors(delegate) {
  return (req, res, next) => {
    delegate(req, (err, o = {}) => {
      if (err) return next(err);
      const origin = req.get('origin');
      if (origin && o.origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.vary('Origin');
        if (o.credentials) res.setHeader('Access-Control-Allow-Credentials', 'true');
      }
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,PUT,PATCH,POST,DELETE');
        const asked = req.get('access-control-request-headers');
        if (asked) { res.setHeader('Access-Control-Allow-Headers', asked); res.vary('Access-Control-Request-Headers'); }
        if (o.maxAge) res.setHeader('Access-Control-Max-Age', String(o.maxAge));
        res.setHeader('Content-Length', '0');
        return res.status(204).end();
      }
      next();
    });
  };
}

/** Baseline security headers for API responses (same set helmet applied before). */
export function securityHeaders({ hsts = false } = {}) {
  return (req, res, next) => {
    res.set({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-site',
      'Origin-Agent-Cluster': '?1',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-DNS-Prefetch-Control': 'off',
      'X-Download-Options': 'noopen',
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Permitted-Cross-Domain-Policies': 'none',
      'X-XSS-Protection': '0',
    });
    if (hsts) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  };
}

/** @param {Record<string, string[]>} directives camelCase directive → sources */
export function csp(directives) {
  const value = Object.entries(directives).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} ${v.join(' ')}`).join(';');
  return (req, res, next) => { res.setHeader('Content-Security-Policy', value); next(); };
}

/** IPv4 as-is; IPv6 bucketed by /56 so one client cannot rotate addresses inside its own allocation. */
export function ipKey(ip = '') {
  const v = String(ip).replace(/^::ffff:/, '');
  if (!v.includes(':')) return v;
  const parts = v.split('::');
  const head = parts[0].split(':').filter(Boolean);
  const tail = parts.length > 1 ? parts[1].split(':').filter(Boolean) : [];
  const full = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail].map((x) => x.padStart(4, '0'));
  return `${full.slice(0, 3).join(':')}:${full[3].slice(0, 2)}00::/56`;
}

/**
 * Fixed-window rate limiter (in memory: correct for one app process; see SECURITY.md for multi-instance notes).
 * Sends the IETF draft-8 `RateLimit` / `RateLimit-Policy` headers.
 * @param {{ name: string, windowMs: number, limit: number, keyGenerator?: (req: any) => string, skip?: (req: any) => boolean, handler: (req: any, res: any) => void }} o
 */
export function rateLimit(o) {
  const hits = new Map();
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, Math.min(o.windowMs, 60_000));
  sweep.unref?.();
  const policy = `"${o.limit}-in-${Math.round(o.windowMs / 1000)}s"; q=${o.limit}; w=${Math.round(o.windowMs / 1000)}`;
  return (req, res, next) => {
    if (o.skip?.(req)) return next();
    const key = o.keyGenerator ? o.keyGenerator(req) : ipKey(req.ip);
    const now = Date.now();
    let e = hits.get(key);
    if (!e || e.reset <= now) { e = { count: 0, reset: now + o.windowMs }; hits.set(key, e); }
    e.count++;
    const remaining = Math.max(0, o.limit - e.count);
    const reset = Math.max(0, Math.ceil((e.reset - now) / 1000));
    res.setHeader('RateLimit-Policy', policy);
    res.setHeader('RateLimit', `"${o.limit}-in-${Math.round(o.windowMs / 1000)}s"; r=${remaining}; t=${reset}`);
    if (e.count > o.limit) {
      res.setHeader('Retry-After', String(reset));
      res.status(429);
      return o.handler(req, res);
    }
    next();
  };
}

export class UploadError extends Error {
  constructor(code, message) { super(message); this.name = 'MulterError'; this.code = code; }
}

/**
 * Multipart uploads from the Web Request (memory only; nothing touches disk before validation).
 * Produces the same objects the media library expects: { fieldname, originalname, mimetype, size, buffer }.
 * @param {{ limits?: { fileSize?: number, files?: number, fields?: number, fieldSize?: number }, fileFilter?: (req: any, file: any, cb: (err: any, ok?: boolean) => void) => void }} o
 */
export function uploads(o = {}) {
  const limits = { fileSize: Infinity, files: 20, fields: 20, fieldSize: 64 * 1024, ...o.limits };
  const parse = (pick) => async (req, res, next) => {
    try {
      if (!req.is('multipart/form-data')) { req.files = []; return next(); }
      const max = limits.fileSize * Math.min(limits.files, 20) + 1024 * 1024;
      if (Number(req.get('content-length') || 0) > max) throw new UploadError('LIMIT_FILE_SIZE', 'File too large');
      const form = await req.raw.formData();
      const files = [];
      const body = {};
      let fields = 0;
      for (const [name, value] of form.entries()) {
        if (typeof value === 'string') {
          if (++fields > limits.fields) throw new UploadError('LIMIT_FIELD_COUNT', 'Too many fields');
          if (value.length > limits.fieldSize) throw new UploadError('LIMIT_FIELD_VALUE', 'Field value too long');
          body[name] = value;
          continue;
        }
        if (!pick.fields.includes(name)) throw new UploadError('LIMIT_UNEXPECTED_FILE', 'Unexpected field');
        if (files.length >= Math.min(limits.files, pick.max)) throw new UploadError('LIMIT_FILE_COUNT', 'Too many files');
        if (value.size > limits.fileSize) throw new UploadError('LIMIT_FILE_SIZE', 'File too large');
        const file = { fieldname: name, originalname: value.name || 'file', encoding: '7bit', mimetype: value.type || 'application/octet-stream', size: value.size, buffer: Buffer.from(await value.arrayBuffer()) };
        if (o.fileFilter) {
          await new Promise((resolve, reject) => o.fileFilter(req, file, (err, ok) => (err ? reject(err) : ok === false ? resolve(false) : resolve(true)))).then((ok) => { if (ok) files.push(file); });
        } else files.push(file);
      }
      req.body = body;
      if (pick.single) req.file = files[0];
      else req.files = files;
      next();
    } catch (e) {
      next(e);
    }
  };
  return {
    array: (field, max = 20) => parse({ fields: [field], max }),
    single: (field) => parse({ fields: [field], max: 1, single: true }),
  };
}
