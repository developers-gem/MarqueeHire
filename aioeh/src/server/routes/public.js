// @ts-check
import { Router as createRouterClass } from '../http/router.js';
const Router = () => new createRouterClass();
import { publicWriteLimiter as writeLimiter } from '../middleware/security.js';
import * as content from '../services/content.js';
import * as catalogue from '../services/catalogue.js';
import * as basket from '../services/basket.js';
import { submitForm } from '../services/forms.js';
import { startReferencePayment, paymentStatus } from '../services/payments/index.js';
import * as paymentRequests from '../services/payments/requests.js';
import { providerInfo } from '../services/payments/provider.js';
import { activeRedirects, resolveRedirect, recordTraffic } from '../services/redirects.js';
import { record404, recordRedirectHits, flushTraffic } from '../services/traffic.js';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { verifyPreview } from '../lib/tokens.js';
import { notFound, unprocessable, zodDetails } from '../lib/errors.js';
import { z } from 'zod';

export const publicRouter = Router();

const cache = (seconds) => (req, res, next) => {
  res.set('Cache-Control', `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=86400`); // CDN caches, purged on publish
  next();
};
const int = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : d);

// ---------------------------------------------------------------- content (read)
// Preview: a signed, short-lived token renders the current draft (never cached).
const previewOf = (req, res, type) => {
  const p = req.query.preview ? verifyPreview(req.query.preview, type) : null;
  if (p) res.set('Cache-Control', 'private, no-store');
  return p;
};

publicRouter.get('/bootstrap', cache(60), async (req, res) => res.json({ data: await content.bootstrap() }));
publicRouter.get('/pages/by-path', cache(60), async (req, res) => {
  const pv = previewOf(req, res, 'page');
  const path = String(req.query.path || '/');
  const data = await content.getPageByPath(path, { preview: Boolean(pv) });
  if (pv && pv.id !== data.id) throw notFound('Page');
  res.json({ data });
});
publicRouter.get('/categories', cache(60), async (req, res) => res.json({ data: await catalogue.listCategories() }));
publicRouter.get('/categories/:slug', cache(60), async (req, res) => res.json({ data: await catalogue.getCategory(req.params.slug) }));
const CatalogueQuery = z.object({
  category: z.string().trim().max(80).regex(/^[a-z0-9-]+$/).optional(), q: z.string().trim().max(80).optional(),
  sort: z.enum(Object.keys(catalogue.SORTS)).default('featured'), page: z.coerce.number().int().min(1).max(500).default(1), limit: z.coerce.number().int().min(1).max(100).default(24),
  kind: z.enum(['item', 'package']).optional(), mode: z.enum(['order', 'quote']).optional(),
  availability: z.string().regex(/^[a-z_,]+$/).max(60).optional(), minPrice: z.coerce.number().min(0).max(1e6).optional(), maxPrice: z.coerce.number().min(0).max(1e6).optional(),
  facets: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
publicRouter.get('/products', cache(60), async (req, res) => {
  const q = CatalogueQuery.safeParse(req.query);
  if (!q.success) throw unprocessable('Invalid catalogue query', zodDetails(q.error));
  const r = await catalogue.listProducts(q.data);
  res.json({ data: r.items, meta: r.meta, facets: r.facets });
});
publicRouter.get('/products/:slug', cache(60), async (req, res) => res.json({ data: await catalogue.getProduct(req.params.slug, { previewId: previewOf(req, res, 'products')?.id }) }));
publicRouter.get('/posts', cache(60), async (req, res) => {
  const r = await content.listPosts({ page: int(req.query.page, 1), limit: Math.min(int(req.query.limit, 12), 50) });
  res.json({ data: r.items, meta: r.meta });
});
publicRouter.get('/posts/:slug', cache(60), async (req, res) => res.json({ data: await content.getPost(req.params.slug, { previewId: previewOf(req, res, 'posts')?.id }) }));
publicRouter.get('/galleries', cache(60), async (req, res) => res.json({ data: await content.listGalleries() }));
publicRouter.get('/galleries/:slug', cache(60), async (req, res) => res.json({ data: await content.getGallery(req.params.slug) }));
publicRouter.get('/testimonials', cache(60), async (req, res) => res.json({ data: await content.listTestimonials({ eventType: req.query.eventType ? String(req.query.eventType) : undefined }) }));
publicRouter.get('/team', cache(60), async (req, res) => res.json({ data: await content.listTeam() }));
publicRouter.get('/case-studies', cache(60), async (req, res) => res.json({ data: await content.listCaseStudies({ eventType: req.query.eventType ? String(req.query.eventType) : undefined }) }));
publicRouter.get('/case-studies/:slug', cache(60), async (req, res) => res.json({ data: await content.getCaseStudy(req.params.slug, { previewId: previewOf(req, res, 'caseStudies')?.id }) }));
publicRouter.get('/jobs', cache(60), async (req, res) => res.json({ data: await content.listJobs() }));
publicRouter.get('/jobs/:slug', cache(60), async (req, res) => res.json({ data: await content.getJob(req.params.slug) }));
publicRouter.get('/faqs', cache(60), async (req, res) => res.json({ data: await content.listFaqs(req.query.group ? String(req.query.group) : undefined) }));
publicRouter.get('/forms/:key', cache(60), async (req, res) => res.json({ data: await content.publicForm(req.params.key) }));
publicRouter.get('/search', async (req, res) => res.json({ data: await content.search(String(req.query.q || '').slice(0, 100)) }));
publicRouter.get('/sitemap', cache(600), async (req, res) => res.json({ data: await content.htmlSitemap() }));
publicRouter.get('/sitemap.xml', cache(600), async (req, res) => res.type('application/xml').send(await content.sitemapXml()));
publicRouter.get('/robots.txt', cache(3600), async (req, res) => res.type('text/plain').send(await content.robotsTxt()));
publicRouter.get('/services', cache(60), async (req, res) => res.json({ data: await content.listServices({ featured: req.query.featured === 'true' }) }));
publicRouter.get('/redirects/active', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, async (req, res) => res.json({ data: await activeRedirects() }));
// Web server → API: batched redirect hits and 404s (404 monitor). Server-to-server only: requires the shared REVALIDATE_SECRET.
const trafficReport = z.object({
  redirects: z.record(z.string().max(500), z.number().int().min(0)).optional(),
  notFound: z.array(z.object({ path: z.string().max(500), count: z.number().int().min(1), referrer: z.string().max(500).optional(), ua: z.string().max(300).optional() })).max(2000).optional(),
});
const sameSecret = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
publicRouter.post('/traffic-report', async (req, res) => {
  if (!sameSecret(req.get('x-revalidate-secret'), config.REVALIDATE_SECRET)) return res.status(401).json({ error: { code: 'unauthorized', message: 'Unauthorized' } });
  const parsed = trafficReport.safeParse(req.body);
  if (!parsed.success) throw unprocessable('Invalid report', zodDetails(parsed.error));
  // `flush: true` writes immediately (tests/operations); otherwise batched with the in-process 404 monitor
  if (req.query.flush === 'true') return res.json({ data: await recordTraffic(parsed.data) });
  recordRedirectHits(parsed.data.redirects || {});
  for (const x of parsed.data.notFound || []) for (let i = 0; i < x.count; i++) record404({ path: x.path, referrer: x.referrer, ua: x.ua });
  res.json({ data: { queued: true } });
});
publicRouter.post('/traffic-report/flush', async (req, res) => {
  if (!sameSecret(req.get('x-revalidate-secret'), config.REVALIDATE_SECRET)) return res.status(401).json({ error: { code: 'unauthorized', message: 'Unauthorized' } });
  res.json({ data: await flushTraffic() });
});
publicRouter.get('/redirects/resolve', async (req, res) => res.json({ data: await resolveRedirect(String(req.query.path || '/')) }));

// ---------------------------------------------------------------- forms
publicRouter.post('/forms/:key/submissions', writeLimiter, async (req, res) => {
  const r = await submitForm(req.params.key, req.body, { ip: req.ip, userAgent: req.get('user-agent'), referrer: req.get('referer') });
  res.status(201).json({ data: r });
});

// ---------------------------------------------------------------- basket & checkout (request-to-book)
const COOKIE = 'aio_basket';
const cookieOpts = { httpOnly: true, sameSite: /** @type {'lax'} */ ('lax'), secure: config.isProd, path: '/', maxAge: 14 * 86400_000 };
const noStore = (req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); };
const withBasket = (create) => async (req, res, next) => {
  let b = await basket.findBasket(req.cookies?.[COOKIE]);
  if (!b && create) {
    b = await basket.newBasket();
    res.cookie(COOKIE, b.token, cookieOpts);
  }
  req.basket = b;
  next();
};
publicRouter.get('/basket', noStore, withBasket(false), async (req, res) => res.json({ data: await basket.viewBasket(req.basket) }));
publicRouter.post('/basket/items', noStore, writeLimiter, withBasket(true), async (req, res) => res.status(201).json({ data: await basket.addItem(req.basket, req.body) }));
publicRouter.patch('/basket/items/:id', noStore, withBasket(true), async (req, res) => res.json({ data: await basket.updateItem(req.basket, req.params.id, req.body) }));
publicRouter.delete('/basket/items/:id', noStore, withBasket(true), async (req, res) => res.json({ data: await basket.removeItem(req.basket, req.params.id) }));
publicRouter.put('/basket/hire', noStore, withBasket(true), async (req, res) => res.json({ data: await basket.setHire(req.basket, req.body) }));
const idemKey = (req) => { const k = req.get('Idempotency-Key'); return k && /^[\w-]{8,80}$/.test(k) ? k : undefined; };
publicRouter.post('/checkout', noStore, writeLimiter, withBasket(true), async (req, res) => {
  const r = await basket.checkout(req.basket, req.body, { idempotencyKey: idemKey(req) });
  res.clearCookie(COOKIE, { path: '/' });
  res.status(201).json({ data: r });
});
publicRouter.get('/orders/:number', noStore, async (req, res) => res.json({ data: await basket.getOrderForCustomer(req.params.number, String(req.query.t || '')) }));
publicRouter.post('/orders/:number/pay', noStore, writeLimiter, async (req, res) => res.status(201).json({ data: await basket.retryOrderPayment(req.params.number, String(req.query.t || req.body?.t || '')) }));

// ---------------------------------------------------------------- payments
/** Which Pay Online experience the site shows: legacy link-out (existing payment page), integrated provider, or phone only. */
publicRouter.get('/payments/config', noStore, async (req, res) => {
  const s = await catalogue.getSetting('payments');
  const provider = providerInfo();
  const mode = !s.enabled ? 'offline' : s.mode === 'provider' && provider.name === 'none' ? 'offline' : s.mode;
  res.json({ data: { mode, legacyUrl: mode === 'legacy' ? s.legacyUrl || null : null, provider: mode === 'provider' ? { name: provider.name, sandbox: provider.sandbox } : null, minAmountCents: s.minAmountCents, maxAmountCents: s.maxAmountCents, referenceHint: s.referenceHint } });
});
publicRouter.post('/payments/reference', noStore, writeLimiter, async (req, res) => {
  res.status(201).json({ data: await startReferencePayment(req.body, idemKey(req)) });
});
/** Return-page status. Verifies with the provider server-side while pending — the browser's word is never taken. */
publicRouter.get('/payments/:id/status', noStore, async (req, res) => res.json({ data: await paymentStatus(req.params.id, String(req.query.t || '')) }));
publicRouter.get('/payment-requests/:token', noStore, async (req, res) => res.json({ data: await paymentRequests.publicView(req.params.token) }));
publicRouter.post('/payment-requests/:token/pay', noStore, writeLimiter, async (req, res) => res.status(201).json({ data: await paymentRequests.pay(req.params.token, idemKey(req)) }));
