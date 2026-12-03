// @ts-check
/**
 * HTTP kernel: turns a standard Web `Request` (what Next.js route handlers receive) into the small `req`/`res`
 * objects the controllers use, runs the router, and returns a Web `Response`.
 *
 *   const app = createKernel(router, { trustProxy: 1 });
 *   export const GET = (request) => app.fetch(request);           // Next.js route handler
 *   supertest(app.node)                                            // tests: Node (req, res) adapter
 *
 * Behaviour mirrors what the API relied on before (Express): `req.ip` honours one trusted proxy hop
 * (X-Forwarded-For), query strings are parsed flat (no nested objects → no operator injection), JSON bodies are
 * limited to 1 MB, errors from body parsing carry `type` = 'entity.parse.failed' | 'entity.too.large'.
 */
import fs from 'node:fs';
import path from 'node:path';

const MIME = { html: 'text/html; charset=utf-8', text: 'text/plain; charset=utf-8', json: 'application/json; charset=utf-8', xml: 'application/xml; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', csv: 'text/csv; charset=utf-8', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ico: 'image/x-icon', woff2: 'font/woff2' };
const mime = (t) => (t.includes('/') ? t : MIME[t.replace(/^\./, '')] || 'application/octet-stream');

class HttpError extends Error {
  constructor(status, type, message) { super(message); this.status = status; this.type = type; }
}

/** Flat query parser: repeated keys become arrays, `a[b]=1` stays the literal key "a[b]". */
function parseQuery(searchParams) {
  const q = {};
  for (const [k, v] of searchParams) {
    if (k in q) q[k] = [].concat(q[k], v);
    else q[k] = v;
  }
  return q;
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function serializeCookie(name, value, o = {}) {
  let s = `${name}=${encodeURIComponent(value)}`;
  if (o.maxAge != null) { s += `; Max-Age=${Math.floor(o.maxAge / 1000)}`; s += `; Expires=${new Date(Date.now() + o.maxAge).toUTCString()}`; } else if (o.expires) s += `; Expires=${new Date(o.expires).toUTCString()}`;
  s += `; Path=${o.path || '/'}`;
  if (o.domain) s += `; Domain=${o.domain}`;
  if (o.httpOnly) s += '; HttpOnly';
  if (o.secure) s += '; Secure';
  if (o.sameSite) s += `; SameSite=${String(o.sameSite)[0].toUpperCase()}${String(o.sameSite).slice(1).toLowerCase()}`;
  return s;
}

async function readBody(request, limit) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > limit) throw new HttpError(413, 'entity.too.large', 'request entity too large');
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length > limit) throw new HttpError(413, 'entity.too.large', 'request entity too large');
  return buf;
}

/**
 * @param {import('./router.js').Router} router
 * @param {{ trustProxy?: number, rawBodyPaths?: RegExp, jsonLimit?: number, rawLimit?: number, formLimit?: number, onFinish?: (req: any, res: any, ms: number) => void, finalHandler?: (err: any, req: any, res: any) => void }} [o]
 */
export function createKernel(router, o = {}) {
  const jsonLimit = o.jsonLimit ?? 1024 * 1024;
  const rawLimit = o.rawLimit ?? 256 * 1024;
  const formLimit = o.formLimit ?? 64 * 1024;

  /**
   * @param {Request} request
   * @param {{ remoteAddress?: string, basePath?: string }} [ctx]
   * @returns {Promise<Response>}
   */
  async function fetchHandler(request, ctx = {}) {
    const started = Date.now();
    const url = new URL(request.url);
    const headers = {};
    request.headers.forEach((v, k) => { headers[k] = v; });
    // Next.js route handlers do not expose the socket address: behind Caddy the client IP comes from X-Forwarded-For;
    // without a proxy (development, tests) the caller is local.
    const remoteAddress = ctx.remoteAddress || '127.0.0.1';
    const xff = String(headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    const trust = o.trustProxy ?? 1;
    const ip = trust > 0 && xff.length ? xff[Math.max(0, xff.length - trust)] : remoteAddress;
    const proto = trust > 0 && headers['x-forwarded-proto'] ? String(headers['x-forwarded-proto']).split(',')[0].trim() : url.protocol.replace(':', '');

    const req = {
      method: request.method.toUpperCase(),
      url: url.pathname + url.search,
      originalUrl: url.pathname + url.search,
      path: url.pathname,
      baseUrl: '',
      params: {},
      query: parseQuery(url.searchParams),
      headers,
      ip,
      ips: xff,
      protocol: proto,
      secure: proto === 'https',
      hostname: (headers['x-forwarded-host'] || headers.host || url.host).split(':')[0],
      socket: { remoteAddress },
      cookies: parseCookies(headers.cookie),
      body: undefined,
      files: undefined,
      file: undefined,
      raw: request, // the Web Request (multipart uploads read it)
      get(name) { return headers[String(name).toLowerCase()]; },
      header(name) { return headers[String(name).toLowerCase()]; },
      accepts(type) { const a = headers.accept || '*/*'; return a.includes('*/*') || a.includes(type) ? type : false; },
      is(type) { return String(headers['content-type'] || '').includes(type); },
    };

    const out = { status: 200, headers: new Headers(), body: null, done: false };
    const listeners = [];
    const res = {
      statusCode: 200,
      locals: {},
      get headersSent() { return out.done; },
      get finished() { return out.done; },
      status(code) { this.statusCode = code; return this; },
      sendStatus(code) { this.statusCode = code; return this.end(); },
      set(name, value) {
        if (typeof name === 'object') { for (const [k, v] of Object.entries(name)) this.setHeader(k, v); return this; }
        this.setHeader(name, value);
        return this;
      },
      header(name, value) { return this.set(name, value); },
      setHeader(name, value) {
        if (String(name).toLowerCase() === 'set-cookie') { out.headers.delete('set-cookie'); for (const c of [].concat(value)) out.headers.append('set-cookie', c); } else out.headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
        return this;
      },
      append(name, value) { out.headers.append(name, value); return this; },
      getHeader(name) { return String(name).toLowerCase() === 'set-cookie' ? out.headers.getSetCookie() : out.headers.get(name) ?? undefined; },
      removeHeader(name) { out.headers.delete(name); },
      vary(field) { const cur = out.headers.get('vary'); if (!cur) out.headers.set('vary', field); else if (!cur.split(/\s*,\s*/).includes(field)) out.headers.set('vary', `${cur}, ${field}`); return this; },
      type(t) { out.headers.set('content-type', mime(t)); return this; },
      cookie(name, value, opts) { out.headers.append('set-cookie', serializeCookie(name, value, opts)); return this; },
      clearCookie(name, opts = {}) { out.headers.append('set-cookie', serializeCookie(name, '', { ...opts, maxAge: undefined, expires: new Date(0) })); return this; },
      attachment(filename) { out.headers.set('content-disposition', `attachment; filename="${String(filename).replace(/"/g, '')}"`); return this; },
      json(obj) { if (!out.headers.has('content-type')) out.headers.set('content-type', MIME.json); return this.end(JSON.stringify(obj)); },
      send(body) {
        if (body == null) return this.end();
        if (Buffer.isBuffer(body) || body instanceof Uint8Array) { if (!out.headers.has('content-type')) out.headers.set('content-type', 'application/octet-stream'); return this.end(body); }
        if (typeof body === 'object') return this.json(body);
        if (!out.headers.has('content-type')) out.headers.set('content-type', MIME.html);
        return this.end(String(body));
      },
      redirect(a, b) { const [code, loc] = typeof a === 'number' ? [a, b] : [302, a]; this.statusCode = code; out.headers.set('location', loc); return this.end(); },
      sendFile(file) {
        const buf = fs.readFileSync(file);
        if (!out.headers.has('content-type')) out.headers.set('content-type', mime(path.extname(file)));
        return this.end(buf);
      },
      write(chunk) { out.body = out.body ? Buffer.concat([Buffer.from(out.body), Buffer.from(chunk)]) : Buffer.from(chunk); return true; },
      end(body) {
        if (out.done) return this;
        if (body !== undefined && body !== null && typeof body !== 'function') out.body = out.body ? Buffer.concat([Buffer.from(out.body), Buffer.from(body)]) : body;
        out.status = this.statusCode;
        out.done = true;
        for (const fn of listeners) { try { fn(); } catch { /* listeners never break a response */ } }
        return this;
      },
      on(event, fn) { if (event === 'finish' || event === 'close') listeners.push(fn); return this; },
    };

    let finish;
    const finished = new Promise((r) => { finish = r; });
    res.on('finish', () => finish());

    try {
      // body parsing (the multipart upload middleware reads req.raw itself)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const ct = String(headers['content-type'] || '').toLowerCase();
        if (o.rawBodyPaths?.test(url.pathname)) req.body = await readBody(request, rawLimit);
        else if (ct.includes('application/json')) {
          const text = (await readBody(request, jsonLimit)).toString('utf8');
          if (text.trim()) {
            let parsed;
            try { parsed = JSON.parse(text); } catch { throw new HttpError(400, 'entity.parse.failed', 'Malformed JSON body'); }
            if (parsed === null || typeof parsed !== 'object') throw new HttpError(400, 'entity.parse.failed', 'JSON body must be an object or array');
            req.body = parsed;
          } else req.body = {};
        } else if (ct.includes('application/x-www-form-urlencoded')) {
          req.body = parseQuery(new URLSearchParams((await readBody(request, formLimit)).toString('utf8')));
        } else if (!ct.includes('multipart/form-data')) req.body = {};
      }
      if (req.body === undefined) req.body = {};
      router.handle(req, res, (err) => o.finalHandler(err, req, res));
    } catch (e) {
      o.finalHandler(e, req, res);
    }

    await finished;
    o.onFinish?.(req, res, Date.now() - started);
    const noBody = req.method === 'HEAD' || [204, 304].includes(out.status);
    return new Response(noBody ? null : out.body, { status: out.status, headers: out.headers });
  }

  /** Node (req, res) adapter: lets supertest and plain Node servers call the kernel. */
  async function node(nreq, nres) {
    const chunks = [];
    for await (const c of nreq) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(nreq.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
    const request = new Request(`http://${nreq.headers.host || 'localhost'}${nreq.url}`, { method: nreq.method, headers, body: ['GET', 'HEAD'].includes(nreq.method) ? undefined : body });
    const response = await fetchHandler(request, { remoteAddress: nreq.socket?.remoteAddress });
    const outHeaders = {};
    response.headers.forEach((v, k) => { if (k !== 'set-cookie') outHeaders[k] = v; });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) outHeaders['set-cookie'] = cookies;
    nres.writeHead(response.status, outHeaders);
    nres.end(response.body ? Buffer.from(await response.arrayBuffer()) : undefined);
  }

  return { fetch: fetchHandler, node };
}

export { HttpError };
