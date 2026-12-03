/**
 * Next.js Proxy — runs before every page request (API, media and static files are excluded by the matcher).
 *  1. dotfiles (.env, .git …) → 404
 *  2. staging protection: SITE_NOINDEX (X-Robots-Tag + robots.txt "Disallow: /") and BASIC_AUTH
 *  3. legacy WordPress URLs → ONE 301 (CMS redirect rules + generic pagination/date patterns + old upload URLs)
 *  4. trailing slash → 301 (Next would use 308)
 *  5. per-request CSP nonce + security headers; x-pathname for the 404 monitor
 */
import { NextResponse } from 'next/server';
import { wordpressPatternRedirect } from '#shared/redirects';

const isProd = process.env.NODE_ENV === 'production';
const NOINDEX = process.env.SITE_NOINDEX === 'true';
const BASIC_AUTH = process.env.BASIC_AUTH || '';
const INTERNAL = process.env.SITE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const SECRET = process.env.REVALIDATE_SECRET || (isProd ? '' : 'dev-revalidate-secret');

// ---------------------------------------------------------------- redirect rules (from the CMS, cached)
const store = (globalThis.__aioehProxy ||= { exact: new Map(), prefix: [], loadedAt: 0, version: -1, loading: null, hits: new Map(), flushTimer: null });
const fresh = () => store.loadedAt && Date.now() - store.loadedAt < 60_000 && store.version === (globalThis.__aioehContentVersion || 0);

async function rules() {
  if (fresh()) return store;
  store.loading ||= (async () => {
    try {
      const r = await fetch(`${INTERNAL}/api/v1/public/redirects/active`, { cache: 'no-store' });
      const { data } = await r.json();
      const exact = new Map();
      const prefix = [];
      for (const x of data) (x.match === 'prefix' ? prefix.push(x) : exact.set(x.from, x));
      Object.assign(store, { exact, prefix, loadedAt: Date.now(), version: globalThis.__aioehContentVersion || 0 });
    } catch {
      // API not ready yet (server starting): keep the previous rules and retry on the next request
    } finally {
      store.loading = null;
    }
  })();
  await store.loading;
  return store;
}

function countHit(from) {
  store.hits.set(from, (store.hits.get(from) || 0) + 1);
  if (store.flushTimer || !SECRET) return;
  store.flushTimer = setTimeout(() => {
    const body = JSON.stringify({ redirects: Object.fromEntries(store.hits) });
    store.hits.clear();
    store.flushTimer = null;
    fetch(`${INTERNAL}/api/v1/public/traffic-report`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-revalidate-secret': SECRET }, body }).catch(() => { });
  }, 30_000);
}

const safeEq = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

function securityHeaders(res, nonce, pathname) {
  const admin = pathname.startsWith('/admin');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
  res.headers.set('X-Frame-Options', admin ? 'DENY' : 'SAMEORIGIN');
  if (NOINDEX || admin) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (isProd) res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.headers.set('Content-Security-Policy', csp(nonce, admin));
  return res;
}

function csp(nonce, admin) {
  return [
    "default-src 'self'",
    // nonce + strict-dynamic: only scripts carrying this response's nonce (Next.js runtime, consent snippet) run;
    // https:/'unsafe-inline' are ignored by CSP3 browsers when a nonce is present (fallback for very old browsers)
    `script-src 'nonce-${nonce}' 'strict-dynamic' https: 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com https://i.ytimg.com https://www.googletagmanager.com https://www.google-analytics.com https://www.facebook.com",
    "media-src 'self' blob: https://res.cloudinary.com",
    "font-src 'self'",
    `connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com${isProd ? '' : ' ws:'}`,
    'frame-src https://www.google.com https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com https://challenges.cloudflare.com https://www.googletagmanager.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${admin ? "'none'" : "'self'"}`,
    ...(isProd ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export async function proxy(request) {
  const { pathname, search } = request.nextUrl;

  // 1. dotfiles never exist here
  if (/\/\.(?!well-known\/)/.test(pathname)) return new NextResponse('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });

  // 2. staging protection
  if (BASIC_AUTH) {
    const given = (() => { try { return atob((request.headers.get('authorization') || '').replace(/^Basic /, '')); } catch { return ''; } })();
    if (!safeEq(given, BASIC_AUTH)) return new NextResponse('Authentication required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="staging", charset="UTF-8"' } });
  }
  if (NOINDEX && pathname === '/robots.txt') return new NextResponse('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain', 'X-Robots-Tag': 'noindex, nofollow' } });

  // 3. legacy URLs (GET/HEAD only)
  if (request.method === 'GET' || request.method === 'HEAD') {
    let path = pathname;
    try { path = decodeURIComponent(pathname); } catch { /* keep raw */ }
    if (path.startsWith('/wp-content/uploads/')) {
      try {
        const r = await fetch(`${INTERNAL}/api/v1/public/redirects/resolve?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
        const { data } = await r.json();
        if (data?.code === 301) return NextResponse.redirect(new URL(data.to, request.url), 301);
      } catch { /* fall through */ }
      return new NextResponse('Gone', { status: 410, headers: { 'content-type': 'text/plain' } });
    }
    const r = await rules();
    const lookup = (p) => r.exact.get(p) || r.exact.get(p.endsWith('/') ? p : `${p}/`) || r.prefix.find((x) => p.startsWith(x.from));
    // WordPress pagination & date archives resolve in ONE hop (shared rule, unit-tested)
    const hit = r.exact.get(path + search) || lookup(path) || wordpressPatternRedirect(path, lookup);
    if (hit) {
      if (hit.from) countHit(hit.from);
      if (hit.code === 410) return new NextResponse('<!doctype html><title>Gone</title><h1>This page has been removed</h1><p><a href="/">Go to the homepage</a></p>', { status: 410, headers: { 'content-type': 'text/html; charset=utf-8' } });
      return NextResponse.redirect(new URL(hit.to, request.url), hit.code);
    }
    // 4. canonical trailing slash (the old site's URL style)
    if (!pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(pathname) && pathname !== '/search') {
      // built from the raw URL: NextURL normalises trailing slashes away when cloned
      return NextResponse.redirect(new URL(`${pathname}/${search}`, request.url), 301);
    }
  }

  // 5. CSP nonce: Next.js reads the request's CSP header and stamps the nonce on its scripts
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-pathname', pathname);
  requestHeaders.set('content-security-policy', csp(nonce, pathname.startsWith('/admin')));
  return securityHeaders(NextResponse.next({ request: { headers: requestHeaders } }), nonce, pathname);
}

export const config = {
  matcher: [
    // everything except the API, media, health check, generated files and Next.js assets
    { source: '/((?!api/|media/|healthz|sitemap\\.xml|_next/static|_next/image|favicon\\.ico).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }] },
  ],
};
