# Backend developer guide (`src/server`)

The backend is part of the single Next.js application. It is plain Node 22 JavaScript with MongoDB 8 through Mongoose 9 and Zod 4 validation, served by Next.js route handlers. **No Express** (or any Express middleware) is used: a small native HTTP kernel (`src/server/http`) gives the routes the familiar `(req, res, next)` shape on top of the Web `Request`/`Response` that Next.js hands over.

The same process serves:
- the **website API** (`/api/v1/public/*`, read-mostly, cached in memory, invalidated on publish);
- the **management API** (`/api/*`, JWT + RBAC + audit);
- **payment webhooks** (`/api/v1/webhooks/payments/:provider`, raw body + signature);
- media files (`/media/*`, on-the-fly resizing);
- `/healthz`, `/sitemap.xml`, `/robots.txt`.

```
src/app/api/[...path]/route.js   GET/POST/PUT/PATCH/DELETE/OPTIONS → ensureDb() → getApp().fetch(request); 503 JSON if the DB is down
src/app/media/[...path]/route.js same, for /media
src/instrumentation.js           Next.js start-up hook → src/server/startup.js
src/server/
  config.js        environment schema (Zod); refuses insecure production settings (docs/ENVIRONMENT.md)
  startup.js       DB connect, monitoring, email transport check, payment reconciliation and outbox retry intervals
  db.js            mongoose connection (strictQuery); ensureDb() memoised connect
  app.js           createApp(): request id + log → security headers → /healthz → /media → webhooks (raw body) → sanitize →
                   public API (CORS, read limiter) → sandbox gateway (sandbox only) → management API (CORS, limiter) → 404 → errors.
                   getApp() keeps one instance per process.
  http/
    router.js      Router: use/get/post/put/patch/delete, path params, sub-routers, async error propagation
    kernel.js      createKernel(router) → { fetch(Request) → Response, node(req, res) }: Express-compatible req/res
                   (query, params, cookies, ip with trust proxy, json/urlencoded/raw body, res.json/status/cookie/redirect…)
    middleware.js  native CORS, security headers, rate limiting (IETF RateLimit headers), multipart uploads
  models/          one Mongoose model per file; index.js is the only import path (generated reference: MONGODB-SCHEMA.md)
  validation/      Zod request schemas (params/query/body) per area
  lib/
    apiRouter.js   resource(): declarative routes. Every route MUST declare `auth` ('public' | 'user' | 'perm.action' | [...]) and a
                   summary, or registration throws. The same registry generates OpenAPI (/api/docs) and the auth tests.
    tokens.js      JWT (HS256 pinned, issuer/audience/typ), preview tokens, opaque tokens
    logger.js      pino JSON logs with redaction + URL token masking
    cache.js       in-memory TTL cache (website API responses, redirects, roles); invalidate() on publish
    errors.js      AppError + helpers; the error middleware never leaks internals
  middleware/      auth (authenticate + requirePerm), validate, sanitize ($/dot keys), security (CORS policy, CSRF, limiters), error
  services/        business logic (no HTTP objects): auth, users, pages, sections, collections (generic CRUD), media(+Store/Usage),
                   content (website API), catalogue, basket (+ checkout), orders, enquiries, quotes, customers, forms, settings,
                   redirects (+ CSV import), traffic (batched redirect hits + 404 monitor), email (SMTP + outbox), audit, security,
                   publish (cache invalidation + content version)
    payments/      provider.js (adapter contract + registry), sandbox.js (test gateway), index.js (create/verify/webhooks/refunds/
                   reconcile), requests.js (payment links)
  controllers/     thin HTTP handlers: call a service, write the audit log, shape the response
  routes/          resource declarations per area (public.js is the website API)
  docs/openapi.js  OpenAPI 3.1 document + HTML viewer
  seed.js          idempotent seed/upgrade (content import, settings back-fill, permissions, redirects, missing-media clean-up)
scripts/           gen-api-docs.js (docs/API.md), gen-schema-docs.js (docs/MONGODB-SCHEMA.md), check-integrity.js
data/              migrated content (extracted/) and curated JSON (content/) used by the seed
tests/api/         node:test + Supertest (createApp().node) against mongodb-memory-server, seeded with the real content
```

## How pages get their data
Server components don't call the API over HTTP. `src/web/lib/api/server.js` gives them the same `services` functions the browser uses, with a transport that builds a `Request` and passes it to `getApp().fetch()` in-process. The same validation, caching, preview and permission rules therefore apply to both.

## Request flow (management API)
`router (apiRouter)` → `authenticate` (Bearer JWT, then user active, then token version, then **session still live**) → `requirePerm(...)` (deny by default, denials security-logged) → `validate` (Zod params/query, then body; parsed values in `req.valid` / `req.body`) → controller → service → model.

## Adding an endpoint
```js
// src/server/routes/x.routes.js
r.post('/:id/archive', { auth: 'enquiries.write', summary: 'Archive an enquiry', params: idParams, body: archiveBody }, c.archive);
```
Then:
1. Implement `c.archive` (controller), which calls a service function. Write the audit entry with `audit(req, 'archive', 'enquiry', id, summary)`.
2. Add a test in `tests/api/`. The security test automatically checks the new route's 401 and 403 behaviour.
3. `npm run docs` regenerates `docs/API.md`.
4. If the website or admin calls it, the **contract test** (`tests/api/contract.test.js`) verifies the call matches a registered route.

No change to `src/app` is needed: the catch-all route handler serves every API path.

## Key rules
- **Money:** integer cents everywhere. All prices, VAT and charges are computed server-side (`src/shared/hire.js`, quotes). Client-sent prices are ignored.
- **Payments:**
  - never trust the browser: status changes only come from signed webhooks or server-side `retrieve()`;
  - amounts are re-verified;
  - idempotency keys are used on checkout and payment starts;
  - see PAYMENTS.md for the adapter contract when adding the client's real provider.
- **Publishing:** services call `contentChanged(kind, paths)` after a content change. This clears the API cache and bumps the content version, which makes the proxy reload its redirect table. Pages are rendered per request, so the change is live on the next request.
- **Media:**
  - files are referenced by id;
  - `MediaUsage` records where each file is used, and a file in use can't be deleted;
  - the seed removes references to media that doesn't exist;
  - `npm run check:integrity` verifies every reference.
- **Redirects:** saved one hop only. Chains are flattened, and loops and catch-alls are refused (`services/redirects.js`). The proxy applies them before rendering.
- **Single process state:** rate-limit counters, the API cache and the traffic batches are in memory. That is correct for the one app container this project runs. Running several instances would need a shared store (see SECURITY.md).
- **Personal data:** keep it out of logs, since pino redaction covers the known fields. Add new secret headers to `lib/logger.js`.

## Operations commands
| Command | What |
|---|---|
| `npm run dev` / `npm start` | Development (hot reload) / production (after `npm run build`) |
| `npm run seed` | Idempotent seed and upgrade (`-- --reset` re-imports content, never users) |
| `npm run test:api` | 198 API tests (in-memory MongoDB) |
| `npm run check:integrity` | Verify every cross-collection reference in the configured database (exit 1 on problems) |
| `npm run docs` / `npm run docs:schema` | Regenerate API.md / MONGODB-SCHEMA.md |

In the production container the same scripts run as `node src/server/seed.js` and `node scripts/check-integrity.js` (DEPLOYMENT.md).

Related: [API.md](API.md) (every endpoint), [MONGODB-SCHEMA.md](MONGODB-SCHEMA.md), [DATABASE.md](DATABASE.md), [PAYMENTS.md](PAYMENTS.md), [SECURITY.md](SECURITY.md), [ENVIRONMENT.md](ENVIRONMENT.md).
