// @ts-check
/**
 * Declarative resource router for the management API (/api/*).
 *
 * Every endpoint MUST declare `auth`:
 *   'public'          – no authentication (e.g. POST /api/enquiries, POST /api/auth/login)
 *   'user'            – any signed-in user (e.g. GET /api/auth/me)
 *   'perm.name' | []  – signed in AND holding every listed permission (deny by default)
 * plus optional Zod `body` / `query` / `params` schemas and middleware (`pre`, e.g. rate limiters, uploads).
 * Registration throws if `auth` is missing, so an unprotected endpoint cannot be added by accident.
 * The same declarations generate the OpenAPI document (/api/docs/openapi.json) and the route-auth test.
 */
import { Router as createRouterClass } from '../http/router.js';
const Router = () => new createRouterClass();
import { authenticate, requirePerm } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

/** @typedef {{ auth: 'public'|'user'|string|string[], summary: string, description?: string, body?: any, docBody?: any, query?: any, params?: any, pre?: any[], responses?: Record<string, string>, consumes?: string, produces?: string, csrf?: boolean }} RouteSpec */
/** @type {{ method: string, path: string, tag: string, spec: RouteSpec }[]} */
export const REGISTRY = [];

/** @param {string} base mount path under /api, e.g. "/pages" @param {{ tag: string, description?: string }} o */
export function resource(base, o) {
  const router = Router();
  const add = (method) => (/** @type {string} */ path, /** @type {RouteSpec} */ spec, ...handlers) => {
    if (!spec || spec.auth === undefined || !spec.summary) throw new Error(`Route ${method.toUpperCase()} /api${base}${path} must declare auth and summary`);
    const chain = [];
    if (spec.auth !== 'public') {
      chain.push(authenticate);
      if (spec.auth !== 'user') chain.push(requirePerm(...[].concat(spec.auth)));
    }
    // params/query are checked before `pre` (e.g. before an upload is parsed); the body after it
    if (spec.params || spec.query) chain.push(validate({ params: spec.params, query: spec.query }));
    chain.push(...(spec.pre || []));
    if (spec.body) chain.push(validate({ body: spec.body }));
    REGISTRY.push({ method, path: `/api${base}${path}`.replace(/(.)\/$/, '$1'), tag: o.tag, spec });
    router[method](path, ...chain, ...handlers);
  };
  return { base, tag: o.tag, description: o.description, router, get: add('get'), post: add('post'), put: add('put'), patch: add('patch'), delete: add('delete') };
}
