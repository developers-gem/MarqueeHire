// @ts-check
/** HTTP hardening: CORS policies per surface, CSRF check for cookie endpoints, rate limiters, CSP for the admin app. */
import { rateLimit, ipKey, csp } from '../http/middleware.js';
import { verifyAccess } from '../lib/tokens.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { securityEvent } from '../services/security.js';

const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

/**
 * CORS: the website delivery API accepts the site origins; the management API accepts only the admin origin.
 * Requests without an Origin (server-to-server, curl) and same-origin requests (the admin SPA served by this API at /admin
 * sends `Origin: <this host>` on POSTs) are allowed — authentication and the CSRF header check still apply.
 * Returned as a cors() options delegate so the request's own origin can be compared.
 */
export const corsFor = (origins) => (req, cb) => {
  const origin = req.get('origin');
  const self = `${req.protocol}://${req.get('host')}`;
  const ok = !origin || origin === self || origins.includes(origin);
  cb(ok ? null : new Error('cors_blocked'), { credentials: true, maxAge: 600, origin: ok });
};
export const publicCors = () => corsFor([...list(config.CORS_ORIGINS), config.ADMIN_ORIGIN]);
export const apiCors = () => corsFor([config.ADMIN_ORIGIN, ...(config.isProd ? [] : [config.SITE_URL])]);

/**
 * CSRF defence for endpoints authenticated by the refresh cookie (refresh, logout, login).
 * The cookie is SameSite=Strict; in addition we require a custom header (cannot be sent cross-site without a
 * CORS preflight, which we refuse) and an allow-listed Origin when the browser sends one.
 */
export function csrfGuard(req, res, next) {
  const origin = req.get('origin');
  const allowed = [config.ADMIN_ORIGIN, `${req.protocol}://${req.get('host')}`];
  if (req.get('x-requested-with') !== 'aioeh-admin' || (origin && !allowed.includes(origin))) {
    securityEvent(req, 'csrf.blocked', { summary: `Cookie request without valid CSRF proof (origin ${origin || 'none'})` });
    return next(new AppError(403, 'csrf', 'Request blocked'));
  }
  next();
}

const limiter = (name, windowMs, limit, message, skip, keyGenerator) => rateLimit({
  name, windowMs, skip, keyGenerator, limit: config.isTest && !process.env.TEST_RATE_LIMITS ? 10_000 : limit,
  handler: (req, res) => {
    securityEvent(req, 'rate_limited', { summary: `Rate limit "${name}" exceeded`, details: { path: req.originalUrl } });
    res.status(429).json({ error: { code: 'rate_limited', message } });
  },
});
/**
 * Management API ceiling, counted per signed-in USER (staff in one office share a public IP), per IP for anonymous calls.
 * The bucket only uses a token whose signature verifies, so forged tokens cannot mint fresh buckets.
 */
const userOrIp = (req) => {
  const h = req.get('authorization') || '';
  if (h.startsWith('Bearer ')) { try { return `u:${verifyAccess(h.slice(7)).sub}`; } catch { /* fall through to IP */ } }
  return `ip:${ipKey(req.ip || '')}`;
};
export const apiLimiter = limiter('api', 60_000, config.API_RATE_LIMIT, 'Too many requests — please slow down.', undefined, userOrIp);
/** Sign-in, refresh and password reset: brute-force protection (accounts additionally lock after 5 failures). */
export const authLimiter = limiter('auth', 15 * 60_000, config.AUTH_RATE_LIMIT, 'Too many attempts. Please wait 15 minutes.');
/** Requests from the SSR web server itself (private address, no X-Forwarded-For) are page renders, not one visitor. */
const PRIVATE_IP = /^(::1|127\.|::ffff:127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:10\.|::ffff:192\.168\.|::ffff:172\.(1[6-9]|2\d|3[01])\.|fc|fd)/;
export const isInternalRender = (req) => !req.get('x-forwarded-for') && PRIVATE_IP.test(req.socket?.remoteAddress || '');
/** Website API reads per visitor IP (scraping / enumeration ceiling). */
export const publicReadLimiter = limiter('public-read', 60_000, config.PUBLIC_READ_RATE_LIMIT, 'Too many requests — please slow down.', isInternalRender);
/** Public writes (enquiries, forms, basket, payments). */
export const publicWriteLimiter = limiter('public-write', 60_000, config.PUBLIC_WRITE_RATE_LIMIT, 'Too many requests — please wait a minute and try again.');

/** JSON API responses never need to load anything. */
export const apiCsp = csp({ defaultSrc: ["'none'"], frameAncestors: ["'none'"] });
