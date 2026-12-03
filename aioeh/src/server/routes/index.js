// @ts-check
/**
 * Management API — mounted at /api.
 *   /api/auth /api/users /api/roles /api/permissions /api/pages /api/sections /api/menus /api/media
 *   /api/services /api/products /api/categories /api/galleries /api/testimonials /api/blog /api/faqs /api/team
 *   /api/case-studies /api/jobs /api/enquiries /api/quotes /api/customers /api/orders /api/payments /api/seo
 *   /api/redirects /api/settings /api/forms + /api/schemas /api/lookup /api/dashboard /api/audit /api/docs
 */
import { Router as createRouterClass } from '../http/router.js';
const Router = () => new createRouterClass();
import authRoutes from './auth.routes.js';
import { users, roles, permissions } from './users.routes.js';
import { pages, sections } from './pages.routes.js';
import mediaRoutes from './media.routes.js';
import { collectionResources } from './collections.routes.js';
import { enquiries, quotes, customers, orders, payments, paymentRequestsR } from './ops.routes.js';
import { menus, settings, seo, forms, admin } from './site.routes.js';
import { buildOpenApi, docsHtml } from '../docs/openapi.js';
import { apiLimiter, apiCsp } from '../middleware/security.js';
import { config } from '../config.js';

export const RESOURCES = [authRoutes, users, roles, permissions, pages, sections, menus, mediaRoutes, ...collectionResources, enquiries, quotes, customers, orders, payments, paymentRequestsR, seo, settings, forms, admin];

export function apiRouter() {
  const api = Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  // docs are public: they describe the contract, never data or secrets
  let spec = null;
  api.get('/docs/openapi.json', (req, res) => res.json((spec ||= buildOpenApi({ tags: RESOURCES.filter((r, i, a) => a.findIndex((x) => x.tag === r.tag) === i).map((r) => ({ name: r.tag, description: r.description })), serverUrl: config.isProd ? '/' : `http://localhost:${config.PORT}` }))));
  api.get('/docs', (req, res) => res.set('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'").type('html').send(docsHtml()));
  api.use(apiCsp);
  api.use(apiLimiter);
  for (const r of RESOURCES) api.use(r.base || '/', r.router);
  return api;
}
