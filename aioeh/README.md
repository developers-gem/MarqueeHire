# All in One Event Hire — website + CMS

Premium website for **marqueehire.ie** with its own CMS and API, built as **one Next.js application** (one language: JavaScript, one framework, one build, one process). The website, the CMS (`/admin`) and the API (`/api`) share one codebase and one origin. The architecture follows `docs/plan/` (approved Phase 1 plan).

## Documentation
**Start here: [docs/HANDOVER.md](docs/HANDOVER.md)**, which maps every deliverable and the guard-rails.

| Guide | For |
|---|---|
| [FRONTEND.md](docs/FRONTEND.md) | Website and admin structure, routing, adding sections and collections |
| [BACKEND.md](docs/BACKEND.md) | API structure, request flow, adding endpoints, key rules |
| [MONGODB-SCHEMA.md](docs/MONGODB-SCHEMA.md) | Every collection, field, index and relationship (generated) |
| [PENDING-APPROVALS.md](docs/PENDING-APPROVALS.md) | What the client still needs to supply, decide or approve |
| [INSTALLATION.md](docs/INSTALLATION.md) | Developers: local set-up, running, tests, troubleshooting |
| [ENVIRONMENT.md](docs/ENVIRONMENT.md) | Every environment variable for local, staging and production |
| [DATABASE.md](docs/DATABASE.md) | MongoDB Atlas / self-hosted set-up, users, collections, indexes, GDPR data |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Architecture, Docker images, Caddy TLS, DNS, CI/CD, rollback, logging, monitoring |
| [BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) | Nightly backups, restore procedures, disaster recovery, drills |
| [SECURITY.md](docs/SECURITY.md) | Security audit findings, controls with test evidence, go-live checklist |
| [QA-REPORT.md](docs/QA-REPORT.md) | Test results, acceptance criteria status, performance, **outstanding issues** |
| [ADMIN.md](docs/ADMIN.md) | CMS user manual (content managers, editors, administrators) |
| [API.md](docs/API.md) | API reference (also live at `/api/docs`) |
| [PAYMENTS.md](docs/PAYMENTS.md) · [PAYMENT-INFO-REQUEST.md](docs/PAYMENT-INFO-REQUEST.md) | Payment architecture, sandbox, the information still needed from the client |
| [seo/SEO-MIGRATION-REPORT.md](docs/seo/SEO-MIGRATION-REPORT.md) · [seo/url-map.csv](docs/seo/url-map.csv) | SEO audit, URL mapping, launch checklist |

```
src/app           Next.js App Router: (site) website routes, (cms)/admin CMS routes, api/[...path] API, media, healthz, sitemap.xml, robots.txt
src/proxy.js      runs before every page: legacy 301s (one hop), trailing slash, per-request CSP nonce, security headers, staging protection
src/web           website UI (server pages load data in-process; client views, CMS section blocks, components) — Tailwind v4, React Hook Form
src/admin         CMS UI (TanStack Query, dnd-kit, TipTap, schema-generated forms)
src/server        API: native HTTP kernel (no Express), routes, controllers, services, Mongoose models, payments, seed
src/shared        Shared Zod contracts: CMS block schemas, dynamic form builder, checkout/pay schemas, money & VAT, redirects
tests/            api (node:test + in-memory MongoDB), shared, components (Vitest), e2e (Playwright + axe-core)
tooling/          WordPress → CMS migration and SEO crawl/validation tools
deploy/           Dockerfile companions: Compose, Caddy (auto-HTTPS), backups, deploy/rollback script
docs/plan         Phase 1 architecture, URL inventory & redirect map (historical: written for the earlier two-service design)
```

## Run locally

Requirements: Node 22.12+, MongoDB 7+ (local `mongod`, Docker or Atlas), Python 3 for the migration scripts only.

```bash
npm install
```
```bash
cp .env.example .env
```
Set `MONGODB_URI`, `JWT_SECRET`, `REVALIDATE_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`, then load the migrated content and create the first Super Admin (idempotent; `-- --reset` re-imports content but never touches users):
```bash
npm run seed
```
```bash
npm run dev
```
Everything runs on http://localhost:3000: the website at `/`, the CMS at `/admin/` and the API at `/api` (reference at `/api/docs`).

Production build:
```bash
npm run build && npm start
```

### Migrated media
Migrated photography is **not committed** (~53 MB). Recreate it from the live site:
```bash
npm run migrate:media
```
Brand assets (`storage/media/brand/`) are committed.

## Tests
```bash
npm test
```
This needs no database: a throwaway MongoDB is started and seeded with the real migrated content.
- **API (198):** public API, auth, content and RBAC, operations, payments and webhooks, security (every route's auth), OWASP regressions, SEO and redirects, email (real SMTP session), password policy, rate limits, the frontend↔API contract and data integrity.
- **Components (26):** Vitest and Testing Library component tests, plus SEO and catalogue-parameter unit tests.
- **Shared (12).**

```bash
npm run test:e2e
```
Run this against a running production build (`BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`). There are 73 Playwright tests:
- SSR crawl and links;
- legacy URLs and the full URL map;
- visitor journeys, forms, ordering and sandbox payments;
- CMS journeys: pages, media, products, FAQs, settings, enquiries and the 404 monitor;
- SEO rendering without JavaScript;
- security headers and CSP nonces;
- client-side navigation;
- a responsive matrix of 7 widths × 8 templates;
- axe accessibility;
- a sweep of every admin screen and every public page for errors;
- the ten integration requirements end to end.

Set `E2E_BROWSERS=chromium,firefox,webkit` to require all three engines (CI does).

```bash
npm run seo:validate
```

```bash
npm run seo:map
```

Results and coverage: [docs/QA-REPORT.md](docs/QA-REPORT.md).

## Deployment
Production and staging run one Docker image (`Dockerfile`, Next.js standalone output) behind Caddy (automatic HTTPS). `deploy/scripts/deploy.sh` backs up the database, deploys, health-checks and rolls back automatically on failure. CI/CD is in `.github/workflows/`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Backend (`src/server`)

```
src/
  config.js            validated environment (refuses insecure defaults in production)
  db.js                MongoDB connection
  models/              one Mongoose model per file (+ index.js barrel)
  validation/          Zod request schemas (shared contracts come from src/shared)
  middleware/          auth (JWT + permissions), validate, sanitize (NoSQL operators), security (CORS/CSRF/rate limits/CSP), error
  services/            business logic: auth, users, pages, sections, collections, media, enquiries, quotes, customers, orders, settings, security log…
  controllers/         HTTP handlers (thin; call services, write the audit log)
  routes/              declarative routes — every endpoint declares auth + validation + docs (lib/apiRouter.js)
  docs/openapi.js      OpenAPI 3.1 generated from the route declarations
  http/                native HTTP kernel: router, Express-compatible req/res over Web Request/Response, CORS, rate limits, uploads
  seed.js              idempotent seed + migrations
```
The API is served by the catch-all route handler `src/app/api/[...path]/route.js`; website pages call the same API in-process.

**Models (24 requested + supporting):**
- **Identity:** User, Role, Permission, RefreshToken, AuditLog.
- **Website:** Page (+ PageRevision), PageSection (section library), Menu, Media (+ MediaUsage), Service, Product, ProductCategory, Gallery, Testimonial, BlogPost, FAQ, TeamMember, CaseStudy, Job, Form, Redirect, SEOSettings, WebsiteSettings.
- **Operations:** Enquiry, Quote, Customer, Order (+ Basket), Payment, Counter, Outbox.

**Management API** (`/api`): auth, users, roles, permissions, pages, sections, menus, media, services, products, categories, galleries, testimonials, blog, faqs, team, case-studies, jobs, enquiries, quotes, customers, orders, payments, seo, redirects, settings, forms, plus schemas, lookup, dashboard and audit. That is 174 endpoints, listed in [docs/API.md](docs/API.md).

Every route is declared with `auth: 'public' | 'user' | '<permission>'`; registration fails without it. A test checks that every protected endpoint returns 401 without a token and 403 without its permission. The only public management endpoints are:
- sign-in, refresh and logout;
- forgot and reset password;
- `POST /api/enquiries` (visitor enquiries).

**Authentication:**
- 15-minute HS256 access JWT, held in memory by the admin.
- Opaque 256-bit refresh token in an `aio_rt` cookie: httpOnly, Secure in production, SameSite=Strict, `Path=/api/auth`. Only its SHA-256 hash is stored. It rotates on every refresh, and reusing an old token revokes the whole session.
- Passwords use Argon2id with a minimum of 12 characters.
- Lockout after 5 failures.
- Password reset:
  - single-use, hashed, 30-minute tokens sent by email;
  - the response never reveals whether an account exists;
  - completing a reset signs the user out everywhere.
- Session list with per-session revoke, and "sign out everywhere".
- A token version kills access tokens immediately on a role, status or password change.

**Security:**
- **Headers:** per-request nonce CSP on every page (website and CMS) from `src/proxy.js`, `default-src 'none'` on the API, HSTS in production, `X-Frame-Options: DENY` + `noindex` on `/admin`.
- **CORS:** allow-lists for the website API and the management API (native implementation; foreign origins are refused server-side).
- **CSRF:** custom header plus an Origin check on cookie endpoints.
- **Rate limits:** API, sign-in/reset, and public writes.
- **Validation:** Zod on every body, query and parameter, with whitelisted sort fields and capped page sizes.
- **NoSQL-injection protection:** keys starting with `$` or containing `.` are stripped; the query parser does not build objects; `strictQuery` is on.
- **Sanitised content:** rich text and embeds go through sanitize-html; regex search terms are escaped.
- **Secure uploads:** MIME allow-list, content sniffing and re-encoding; SVG is blocked.
- **CSV export:** protected against formula injection.
- **Errors:** centralised handling; no stack traces in production.
- **Security log:** sign-ins, failures, lockouts, token reuse, permission denials, CSRF/CORS blocks, rate limits, rejected uploads, exports and resets go to the AuditLog (category `security`) and the structured log. Credentials and tokens are redacted from logs.

**Enquiries:**
- Visitors submit through `POST /api/enquiries` or the website's CMS forms. Fields: name, email, phone, event type, location, date, guests, marquee requirements, additional requirements, message and consent.
- Each enquiry gets an `ENQ-YYYY-NNNNNN` number and is linked to a Customer, de-duplicated by email.
- Staff can filter, assign (the assignee is emailed), change status, add notes, schedule and complete follow-ups (with due/overdue views), read the full history timeline, export to CSV and delete for GDPR.
- Staff can also create a quote from an enquiry. Quote totals are calculated on the server; sending a quote marks the enquiry "quoted", and acceptance marks it "won".

**Upgrading from Phase 3:**
- Run `npm run seed`. It migrates the old `settings` collection to WebsiteSettings/SEOSettings and old `submissions` to Enquiries, links existing orders to Customers, fills the Permission catalogue, and grants the new modules (services, quotes, customers) to the built-in roles.
- The admin moved from `/api/v1/admin/*` to `/api/*`. The website's `/api/v1/public/*` API is unchanged.
- Regenerate the docs with `npm run docs`.

## How content works (no hard-coded content)
- **Pages** are CMS documents made of typed **sections** (`src/shared/blocks.js`, 30 types, each with common section settings: background, alignment, spacing, width, device visibility, anchor). Each page has a draft working copy plus a published snapshot. The API validates every save against the section contract, hydrates media and collection references, and serves `GET /api/v1/public/pages/by-path`. The website renders them with `BlockRenderer`. Adding a section type means one schema plus one component.
- **Typed collections** each have their own API resource: products, categories, posts, galleries, testimonials, jobs, FAQs and forms.
- **Layout data** (menus including the mega-menu, contact details, announcement bar, footer, consent texts, commerce rules) comes from `GET /public/bootstrap`.
- **Forms** (estimate, contact, careers) are CMS definitions. The same Zod schema validates in the browser and on the API, and conditional fields are supported.
- **Storage:** MongoDB via Mongoose (`src/server/models`). `data/content` and `data/extracted` are now only seed sources. Edits in the CMS are live as soon as they're published: pages render per request, the API cache is invalidated on write, and the proxy reloads its redirect table. No redeploy is needed.
- **Admin forms are generated from the same Zod contracts** (`z.toJSONSchema`), so the website, the API validation and the CMS fields can't drift apart.

## SEO
SSR HTML for every page, unique titles and descriptions, canonical URLs, robots rules, Open Graph and Twitter tags, and JSON-LD:
- LocalBusiness, WebSite and SearchAction on the homepage
- Service on landing pages
- Product and Offer (ex-VAT) on product pages
- Article on news posts
- FAQPage on the FAQ page
- BreadcrumbList on all of the above

Other SEO plumbing:
- `/sitemap.xml` (with image entries), `/robots.txt` and an HTML `/sitemap/`
- legacy redirects (134 rules, generated from the approved URL map) applied before rendering
- a wildcard 301 from `/wp-content/uploads/*` to the migrated images
- the trailing-slash URL style is preserved

## Product hire, ordering and payments (Phase 5)
Full guide: **[docs/PAYMENTS.md](docs/PAYMENTS.md)**. Information still needed from the client: **[docs/PAYMENT-INFO-REQUEST.md](docs/PAYMENT-INFO-REQUEST.md)**.

**Catalogue:**
- Products have a SKU, main image plus gallery, hire price with a pricing unit, availability, specifications, min/max quantity, status and SEO.
- Quote-only products go on a quote request in the same basket.
- Category, listing and detail pages have search, filters with counts, sorting, a lightbox gallery and related products.

**Ordering:**
- Hire start and return dates, collection or delivery (county, then address and site notes), review, and an idempotent submit.
- Charges (per-day units, delivery zones or "to be confirmed", optional damage waiver, minimum order, VAT) are calculated on the server.
- The default model is **request to book**: no payment at checkout. The office confirms pricing and availability, then emails a secure payment link.
- Pay-at-checkout (full or deposit) is a setting. It is never used while any price is still to be confirmed.

**Payments:**
- Provider-agnostic adapter with server-side hosted-page sessions, signed and deduplicated webhooks, and server-to-server verification (the browser is never trusted).
- Amount checks, idempotency throughout, refunds (API or recorded), payment links, reconciliation, and an admin dashboard with CSV export.
- **The client's provider is unconfirmed**, so no real provider is integrated. `PAYMENT_PROVIDER=none` is the production default. `PAYMENT_PROVIDER=sandbox` is the built-in test gateway, with test cards and 3-D Secure, for development and staging; it refuses to run on the live site.
- Pay Online stays on the **existing payment page** (`payments.mode = legacy`) until the replacement is tested and approved.

## Content flagged for the client (carried over as-is from the current site)
- Privacy policy (empty on the current site) and full hire T&Cs: placeholders, **legal content required**.
- Opening hours: placeholder (`settings.json`), to be confirmed.
- 2019 job adverts are shown with a "please confirm still open" notice. JobPosting schema is withheld until they're confirmed.
- Product names and descriptions are migrated verbatim (e.g. "Home Party Packages-20 people", all-caps terms text). All three party packages share one photo, and some product photos have inconsistent backgrounds. A photography and copy refresh is recommended.
- The blog has been dormant since 2021, so the homepage pins evergreen articles. One COVID post image appears to be third-party stock and needs a licence check.
- 5 images referenced by old posts are already 404 on the live site and were skipped. One "stock-footage" image was deliberately not migrated.
- Alt text was generated from context for migrated images. Hero images have hand-written alt text (`data/content/media-overrides.json`); the rest should be reviewed in the CMS.
