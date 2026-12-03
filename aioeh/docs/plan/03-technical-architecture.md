# 03 — Technical Architecture

Covers deliverables **C** (frontend), **D** (backend), **E** (MongoDB schema), **F** (API), **G** (CMS modules), **H** (auth & security) and **K** (media).

---

## 0. System overview and key decisions

```
                         ┌──────────────── Cloudflare (DNS · CDN · WAF · Turnstile) ────────────────┐
                         │                                                                           │
  Visitors ──► www.marqueehire.ie ──► WEB (React + React Router v7 framework mode, SSR on Node/Express)
                         │                │  loaders call API server-to-server (Axios)                │
  Staff ──► admin.marqueehire.ie ──► ADMIN (React SPA, Vite, static on CDN) ──Axios──┐                 │
                         │                                                          ▼                 │
                         │                                   API (Node 22 LTS + Express 5, REST /api/v1)
                         │                                    ├─ MongoDB Atlas (EU region, replica set)
                         │                                    ├─ Cloudinary (media; signed uploads)
                         │                                    ├─ Email provider (transactional) [CLIENT]
                         │                                    ├─ Payment gateway (hosted page + webhooks) [CLIENT]
                         │                                    └─ Job queue (Agenda on MongoDB): emails, sitemap, purge
                         └───────────────────────────────────────────────────────────────────────────┘
```

| # | Decision | Rationale |
|---|---|---|
| ADR-01 | **SSR for the public site, using React Router v7 "framework mode" on an Express adapter.** Not a client-only SPA. | Meets the brief (React, React Router, JS) while making every page crawlable as HTML, with fast LCP and correct per-page meta and JSON-LD. A CSR-only SPA is a major SEO risk for a site that lives on local organic search. |
| ADR-02 | **Separate admin SPA** (Vite + React Router), deployed on its own subdomain | Isolates admin bundles and CSP, keeps public JS small, and allows stricter security headers |
| ADR-03 | **API-first REST** (`/api/v1`), with versioned public (read) and admin (write) surfaces | The CMS stays independent of the frontend, and future apps (POS, mobile) can reuse it |
| ADR-04 | **Monorepo** (npm or pnpm workspaces) with a `packages/shared` of **Zod schemas** used by web, admin and API | One source of truth for validation and block definitions |
| ADR-05 | **JavaScript (ES2023, ESM) with JSDoc types and `// @ts-check`**, as the brief requires | Gets most of TypeScript's safety without changing the mandated stack. Migrating to TS later is straightforward. [CLIENT/agency preference] |
| ADR-06 | **Block-based content model** (pages hold ordered, typed blocks) | Lets the client manage "almost every section" without developer help, while keeping design consistent |
| ADR-07 | **Payment provider adapter interface** | The gateway is unconfirmed, and the adapter lets it change without a rewrite |
| ADR-08 | **Rich text: TipTap (ProseMirror)**, stored as JSON plus sanitised HTML | Structured, safe, and extensible with custom nodes (CTA button, image, embed) |
| ADR-09 | **Edge caching with purge-on-publish** | Public pages are CDN-cached (`s-maxage`, `stale-while-revalidate`), and the API purges URLs when content is published |

**Hosting (recommendation, [CLIENT] budget):** web and API on a managed container platform (e.g. Render, Fly.io, DigitalOcean App Platform, or AWS ECS/Fargate), **MongoDB Atlas M10+ in an EU region** (Ireland or Frankfurt) with continuous backup, Cloudflare in front, Cloudinary, plus Sentry for errors and uptime monitoring.

---

## C. Frontend component architecture

### C.1 Repository layout

```
aioeh/
├─ apps/
│  ├─ web/                      # public site (SSR)
│  │  ├─ app/
│  │  │  ├─ root.jsx            # <html>, global meta, consent, GTM loader, error boundary
│  │  │  ├─ routes.js           # route config (see C.3)
│  │  │  ├─ routes/             # route modules: loader + meta + component
│  │  │  ├─ blocks/             # one component per CMS block type + BlockRenderer registry
│  │  │  ├─ components/         # layout, ui primitives, domain components
│  │  │  ├─ lib/                # api client (axios), seo helpers, jsonld builders, cloudinary url builder, formatters
│  │  │  └─ styles/tailwind.css
│  │  └─ server.js              # Express + @react-router/express, compression, security headers, redirects middleware
│  └─ admin/                    # CMS SPA
│     └─ src/{routes,features/<module>,components,lib,hooks}
├─ services/api/                # Express API (see D)
├─ packages/
│  ├─ shared/                   # zod schemas (blocks, entities, forms), constants, permissions, slug utils
│  ├─ ui-tokens/                # tailwind preset (design tokens), shared by web & admin
│  └─ eslint-config/
└─ tooling/ (migration scripts, seeders, redirect verifier, lighthouse config)
```

### C.2 Public site components

| Layer | Components |
|---|---|
| **Layout** | `SiteShell`, `UtilityBar` (phone, email, Pay Online), `Header` (sticky, transparent-over-hero variant), `MegaMenu`, `MobileNav` (focus-trapped drawer), `AnnouncementBar`, `Footer` (columns, awards, socials, legal), `CookieConsent` (banner and preferences modal), `StickyCTA` (mobile), `Breadcrumbs` |
| **UI primitives** | `Container`, `Section` (surface variants: white, ivory, stone, dark, brand), `Heading` (with eyebrow and divider), `Button` / `ButtonLink` (primary, secondary, ghost, pill), `RichText` (renders sanitised TipTap HTML), `CldImage` (Cloudinary responsive `srcset`, LQIP blur, `fetchpriority` for LCP), `BackgroundVideo`, `Icon`, `Badge`, `Card`, `Tabs`, `Accordion`, `Modal`, `Lightbox`, `Carousel` (Embla, accessible), `Pagination`, `Skeleton` |
| **Blocks** (CMS) | `HeroBlock` (image, video or slider; H1; CTAs), `IntroBlock`, `RichTextBlock`, `MediaTextBlock` (left/right), `CardGridBlock` (services, sectors, products), `FeatureListBlock`, `StatsBlock`, `ProcessStepsBlock` (01–04), `TestimonialsBlock`, `GalleryTeaserBlock`, `ProductCarouselBlock`, `CategoryGridBlock`, `TeamStripBlock` (phone CTA), `CTABannerBlock`, `LogoStripBlock`, `AwardsBlock`, `FAQBlock`, `PromoBannerBlock`, `VideoBlock`, `FormBlock` (embeds a CMS form), `DownloadsBlock`, `SpacerDividerBlock`, `HtmlEmbedBlock` (admin-only, sanitised) |
| **Catalogue** | `CategoryNav`, `ProductGrid`, `ProductCard`, `ProductGallery`, `PriceDisplay` (ex and inc VAT, "Price on request"), `QuantityStepper` (respects case size and min qty), `AddToBasket`, `PackageContents`, `RelatedProducts` |
| **Commerce** | `BasketDrawer`, `BasketTable`, `HireDatePicker` (lead-time and blackout rules), `FulfilmentSelector` (collection or delivery request), `CheckoutSteps`, `AddressFields` (Irish counties, Eircode), `OrderSummary`, `PaymentRedirect`, `PaymentStatus` |
| **Forms** | `DynamicForm` (renders a CMS form definition with React Hook Form + Zod resolver, multi-step, conditional logic), `TurnstileField`, `FileUploadField`, `PayOnlineForm` |
| **Content** | `PostCard`, `PostList`, `ArticleLayout`, `ShareLinks`, `GalleryGrid` (masonry), `AlbumCard`, `TestimonialCard`, `JobCard`, `SearchBox` and `SearchResults` |
| **SEO** | route `meta()` exports built by `buildMeta(entity.seo, defaults)`; `<JsonLd>` (Organization/LocalBusiness, BreadcrumbList, Product/Offer, Article, FAQPage, Service) |

**Rendering pattern:** each route `loader` calls the API, returns typed data plus `seo`, and sets `Cache-Control` headers. The component renders `<BlockRenderer blocks={page.blocks}/>`, where the registry maps `block.type` to a component and an unknown type renders nothing (with a log entry). Basket mutations, forms and search are client-side Axios calls. **React Hook Form + Zod** run on every form, with the same Zod schema validated again on the server.

### C.3 Public routes

| Route | Loader data | Cache |
|---|---|---|
| `/` and `/*` (CMS pages by path) | `GET /public/pages/by-path?path=` | CDN 10 min, SWR 1 day, purge on publish |
| `/product-hire/`, `/product-hire/:category/` | categories, products (paged) | same |
| `/product/:slug/` | product + related | same |
| `/gallery/`, `/gallery/:slug/` | albums | same |
| `/news/`, `/news/:slug/`, `/news/category/:slug/` | posts | same |
| `/testimonials/`, `/careers/`, `/careers/:slug/`, `/faqs/` | collections | same |
| `/receive-an-estimate/`, `/contact-us/` | page + form definition | same (the form posts to the API) |
| `/basket/`, `/checkout/`, `/order/:id/confirmation/` | client-side | `private, no-store`, noindex |
| `/pay-online/`, `/pay/:token`, `/pay-online/confirmation/` | settings / payment request | `no-store`, noindex |
| `/sitemap.xml`, `/robots.txt` | proxied from the API | CDN 1 h |
| `*` | redirect lookup (middleware), else 404 | 404 page |

**Redirect middleware** (in `server.js`, before rendering) checks an in-memory map of active redirects, refreshed every 60 s and invalidated by webhook on change. It returns 301/302/410 before any React work is done.

### C.4 Admin SPA
- **Stack:** React, React Router (data routers), Axios (an interceptor attaches the access token and handles 401 with silent refresh), **TanStack Query** for server-state caching, React Hook Form + Zod, TipTap, dnd-kit (block and menu reordering), a Tailwind-based admin UI kit.
- **Feature modules** (`src/features/*`): `auth`, `dashboard`, `pages`, `blocks`, `menus`, `settings`, `products`, `categories`, `packages`, `posts`, `galleries`, `testimonials`, `team`, `jobs`, `faqs`, `media`, `forms`, `submissions`, `enquiries`, `orders`, `payments`, `redirects`, `seo`, `users`, `audit`.
- **Permissions:** route guards plus `<Can permission="pages.publish">` wrappers, driven by `packages/shared/permissions.js`.
- **Preview:** "Preview" requests a short-lived signed preview token. The web app renders the draft version at `/__preview?token=…` (noindex, no-store).

---

## D. Backend architecture

### D.1 Layering

```
services/api/src/
├─ app.js                 # express app: helmet, cors(allowlist), compression, json limits, cookie-parser,
│                         # request-id, pino-http logger, rate limiters, routes, 404, error handler
├─ server.js              # boot: env validation (zod), mongoose connect, agenda start, graceful shutdown
├─ config/                # env schema, cloudinary, email, payment provider selection
├─ routes/v1/{public,admin,auth,webhooks}/*.routes.js
├─ controllers/           # thin: parse → call service → shape response
├─ services/              # business logic (PageService, CatalogueService, CheckoutService, PaymentService …)
├─ models/                # mongoose schemas (E)
├─ middleware/            # authenticate, authorize(perm), validate(zodSchema), rateLimit, idempotency, upload, audit
├─ payments/              # provider adapters (see 04 §2): index.js + <provider>.adapter.js
├─ email/                 # provider adapter + templates (MJML/React Email) + render
├─ jobs/                  # agenda job definitions: send-email, purge-cdn, rebuild-sitemap, expire-baskets,
│                         # expire-payment-links, retention-purge, reconcile-payments
├─ lib/                   # errors (AppError), pagination, slug, money (integer cents), vat, sanitize-html, jwt
└─ tests/
```

**Conventions**
- **Money as integer cents** (`priceExVatCents`), with VAT computed on the server and per-line rounding documented. VAT rate comes from settings (default 23%).
- **Response envelope:** `{ data, meta }`, and errors as `{ error: { code, message, details[] }, requestId }`. Errors follow the RFC 7807 shape.
- **Pagination:** `?page=&limit=` (max 100), plus `meta.total`; or cursor pagination for large logs.
- **Validation:** every route has a Zod schema for `params`, `query` and `body`, and unknown keys are stripped.
- **Idempotency:** `Idempotency-Key` header on checkout, payment-intent creation and refunds, stored for 24 h.
- **Observability:** pino JSON logs with a request ID, Sentry, a `/healthz` (liveness) and `/readyz` (Mongo ping) endpoint, and an uptime monitor.
- **Background jobs:** Agenda (MongoDB-backed, so no Redis is needed in v1) for emails with retries, CDN purge, sitemap rebuild and retention jobs. If load grows, swap in BullMQ + Redis.

### D.2 Publish pipeline
`PATCH /admin/pages/:id/publish` → validate blocks → snapshot a revision → set `publishedVersion` → queue **purge-cdn** (page path plus anything that references it, e.g. menus) → queue **rebuild-sitemap** → write the audit log.

---

## E. MongoDB schema design

Common fields on every collection: `_id`, `createdAt`, `updatedAt` (timestamps), `createdBy`, `updatedBy` (User refs), and soft delete via `deletedAt` where noted.
Shared sub-schemas:

```js
// SeoSchema — embedded in every routable entity
{ title: String /*≤60 warn*/, description: String /*≤160 warn*/, canonical: String, robots: { index: Boolean, follow: Boolean },
  ogImage: { type: ObjectId, ref: 'Media' }, schemaType: String, noSitemap: Boolean }

// MediaRef — how content points to images
{ media: { type: ObjectId, ref: 'Media' }, alt: String /* override */, focal: { x: Number, y: Number } }

// PublishState
{ status: { type: String, enum: ['draft','scheduled','published','archived'], index: true },
  publishAt: Date, publishedAt: Date }
```

### E.1 Identity and access

| Collection | Key fields | Indexes |
|---|---|---|
| **users** | `email` (unique, lowercased), `passwordHash` (argon2id), `name`, `role` (enum: superadmin, admin, editor, author, sales, viewer), `permissionsExtra[]`, `status` (invited, active, disabled), `mfa: { enabled, secretEnc, recoveryCodesHash[] }`, `failedLogins`, `lockedUntil`, `lastLoginAt`, `passwordChangedAt` | `email` unique |
| **refreshTokens** | `user`, `tokenHash` (SHA-256), `family` (UUID), `replacedBy`, `expiresAt`, `revokedAt`, `ip`, `userAgent` | `tokenHash` unique; `user`; **TTL** on `expiresAt` |
| **passwordResets / invites** | `user`, `tokenHash`, `expiresAt`, `usedAt` | TTL |
| **auditLogs** | `actor`, `action` (e.g. `page.publish`), `entityType`, `entityId`, `diff` (JSON patch, PII-minimised), `ip`, `at` | `{entityType, entityId, at}`, `{actor, at}`; TTL 2 years [CLIENT] |

### E.2 Content

| Collection | Key fields | Indexes |
|---|---|---|
| **pages** | `title`, `slug`, `path` (unique, computed from parent chain), `parent`, `template` (enum: standard, landing, legal, contact), `blocks: [Block]` (draft), `published: { blocks, title, seo, version }`, `seo`, `PublishState`, `order`, `showInNav` | `path` unique; `{status, publishAt}` |
| **pageRevisions** | `page`, `version`, `snapshot` (title, blocks, seo), `author`, `note` | `{page, version}` unique; keep the last 50 per page |
| **Block** (embedded, discriminated by `type`) | `_id` (stable key), `type`, `enabled`, `anchor`, `surface`, `data` (validated by the Zod schema for that `type` in `packages/shared/blocks/*`) | — |
| **posts** | `title`, `slug` (unique), `excerpt`, `content: { json, html }`, `featuredImage: MediaRef`, `author`, `categories[]`, `tags[]`, `seo`, `PublishState`, `legacyUrl`, `readingTime` | `slug` unique; `{status, publishedAt:-1}`; text index (title, excerpt) |
| **postCategories / tags** | `name`, `slug`, `description`, `seo` | `slug` unique |
| **galleries** | `title`, `slug`, `eventType`, `cover: MediaRef`, `images: [MediaRef + caption]`, `description`, `seo`, `PublishState`, `order` | `slug` unique |
| **testimonials** | `name`, `location`, `eventType`, `eventDate`, `quote`, `headline`, `photo`, `rating?`, `featured`, `order`, `status`, `legacySlug` | `{featured, order}` |
| **caseStudies** [optional] | `title`, `slug`, `eventType`, `location`, `guests`, `blocks[]`, `gallery`, `testimonial`, `seo`, `PublishState` | `slug` unique |
| **teamMembers** | `name`, `role`, `photo`, `phone`, `email`, `bio`, `order`, `active` | — |
| **jobs** | `title`, `slug`, `location`, `type`, `description{json,html}`, `closingDate`, `status`, `seo` | `slug` unique |
| **faqs** | `question`, `answer{json,html}`, `group`, `order`, `status` | `{group, order}` |
| **logos / awards** | `name`, `image`, `url`, `kind` (client, award, accreditation), `order` | — |
| **menus** | `key` (header, footer-1…4, utility, legal), `items: [{ label, kind: page/category/post/url, ref, url, children[], columnTitle, image, highlight }]` (max depth 3) | `key` unique |
| **settings** (singleton docs by `key`) | `site` (name, logo, favicon, contact, addresses, hours, socials), `commerce` (vatRate, currency, leadTimeHours = 48, rentalPeriodHours = 72, blackoutDates[], collectionAddress, deliveryEnabled, onlinePaymentMode), `payments` (minAmountCents = 1000, referencePattern = `^AIO`), `notifications` (recipients per form and event), `seoDefaults`, `tracking` (gtmId, metaPixelId, consentConfig), `announcement` | `key` unique |
| **redirects** | `from` (normalised path, unique), `to`, `code` (301, 302, 410), `hits`, `lastHitAt`, `source` (migration, manual, auto-slug-change), `active` | `from` unique |
| **notFoundLogs** | `path`, `count`, `lastSeenAt`, `referrers[]` (capped) | `path` unique; TTL 180 d |

**Slug-change safety:** when a published entity's slug or path changes, the API automatically creates a 301 redirect from the old path, and checks for and collapses redirect chains.

### E.3 Catalogue

| Collection | Key fields | Indexes |
|---|---|---|
| **productCategories** | `name`, `slug`, `parent`, `description{json,html}`, `image`, `order`, `seo`, `status`, `legacySlug` | `slug` unique; `{parent, order}` |
| **products** | `name`, `slug`, `sku`, `kind` (item, package), `categories[]`, `primaryCategory`, `shortDescription`, `description{json,html}`, `images: [MediaRef]`, `priceExVatCents`, `vatRateOverride?`, `priceOnRequest` (bool), `purchasable` (bool), `caseSize`, `unitLabel`, `minQty`, `maxQty`, `specs: [{label, value}]`, `variants: [{ name, attributes:{}, sku, priceExVatCents, stock? }]`, `components: [{ product, qty, labelOverride }]` (packages), `related[]`, `tags[]`, `seo`, `status`, `order`, `legacyId`, `legacyUrl` | `slug` unique; `{categories, status, order}`; `{kind}`; text index (name, sku, tags) |
| **inventory** [phase 2, CLIENT] | `product`, `variant`, `totalUnits`, `reservations: [{ order, from, to, qty }]` | `{product, 'reservations.from'}` |

### E.4 Forms, enquiries, customers

| Collection | Key fields | Indexes |
|---|---|---|
| **forms** | `key` (estimate, contact, careers, brochure), `name`, `steps: [{ title, fields: [{ name, type (text, email, tel, number, date, select, radio, checkbox, textarea, address, file, eircode, consent, hidden), label, placeholder, required, options[], validation{min, max, pattern}, conditional{field, op, value}, width }] }]`, `notifyEmails[]`, `autoresponderTemplate`, `successMessage`, `redirectTo`, `spam{turnstile, honeypot}`, `retentionDays` | `key` unique |
| **submissions** | `form`, `formKey`, `data` (validated against the form definition at submit time), `files[]` (private Cloudinary or S3 refs), `meta{ip (hashed), ua, utm{}, referrer, consent}`, `status` (new, read, spam, archived) | `{formKey, createdAt:-1}`; TTL via `purgeAt` |
| **enquiries** | `submission`, `customer`, `eventType`, `eventDate`, `guests`, `days`, `status` (new, contacted, quoted, won, lost), `assignee`, `aioReference`, `quoteValueCents`, `notes[{by, at, text}]` | `{status, createdAt}`; `aioReference` |
| **customers** | `email` (unique), `name`, `phone`, `addresses[]`, `marketingConsent{given, at, source}`, `orders[]`, `enquiries[]` | `email` unique |

### E.5 Commerce and payments

| Collection | Key fields | Indexes |
|---|---|---|
| **baskets** | `token` (opaque, in an httpOnly cookie), `items: [{ product, variant, qty, unitPriceExVatCents (snapshot), name }]`, `hireStart`, `hireEnd`, `fulfilment` (collection, delivery-request), `expiresAt` | `token` unique; TTL |
| **orders** | `number` (e.g. `AIO-W-2026-000123` from a `counters` collection), `customer`, `items` (snapshot), `hireStart`, `hireEnd`, `fulfilment`, `deliveryAddress`, `totals{ subtotalExVat, vat, total, currency:'EUR' }`, `status` (pending_payment, pending_confirmation, confirmed, unavailable, ready, out, returned, closed, cancelled), `paymentStatus` (unpaid, authorised, paid, partially_refunded, refunded, failed), `termsAcceptedAt`, `termsVersion`, `notes[]`, `statusHistory[]` | `number` unique; `{status, hireStart}`; `customer` |
| **paymentRequests** | `token` (random 32 bytes, stored hashed), `reference` (AIO…), `amountCents`, `customerEmail`, `description`, `expiresAt`, `status` (open, paid, expired, cancelled), `createdBy`, `payment` | `tokenHash` unique; `reference` |
| **payments** | `provider`, `providerRef` (unique per provider), `purpose` (order, reference, payment_request), `order?`, `paymentRequest?`, `reference`, `amountCents`, `currency`, `status` (created, pending, authorised, succeeded, failed, cancelled, refunded, partially_refunded), `payer{name, email, phone, address}`, `refunds[{ amountCents, providerRef, by, at, reason }]`, `rawEvents[]` (redacted webhook payloads), `idempotencyKey` | `{provider, providerRef}` unique; `reference`; `{status, createdAt}` |
| **webhookEvents** | `provider`, `eventId` (unique), `type`, `receivedAt`, `processedAt`, `error` | `{provider, eventId}` unique (dedupe) |
| **counters** | `_id` (sequence name), `seq` | — |
| **emailLogs** | `to`, `template`, `subject`, `providerMessageId`, `status`, `error`, `relatedEntity` | TTL 1 year |

### E.6 Media

| Collection | Key fields | Indexes |
|---|---|---|
| **media** | `provider:'cloudinary'`, `publicId` (unique), `resourceType` (image, video, raw), `format`, `width`, `height`, `bytes`, `duration?`, `alt` (required for images on publish), `caption`, `credit`, `focal{x, y}`, `folder`, `tags[]`, `blurDataUrl` (LQIP), `dominantColor`, `usage: [{ entityType, entityId, field }]` (maintained on save), `legacyUrl` (old WP path), `private` (bool) | `publicId` unique; `{folder, createdAt:-1}`; `tags`; `legacyUrl` |

---

## F. API endpoint documentation (v1)

Base: `https://api.marqueehire.ie/api/v1` (or `/api/v1` behind the same origin).
**Auth:** `Authorization: Bearer <accessToken>` on `/admin/*`. Public endpoints are anonymous, rate-limited and CDN-cacheable.
`perm` = the permission required (see H.3).

### F.1 Auth

| Method | Path | Body / notes | Response |
|---|---|---|---|
| POST | `/auth/login` | `{email, password}` → if MFA is enabled, returns `{mfaRequired, mfaToken}` | `{accessToken, user}` + sets the `rt` cookie |
| POST | `/auth/mfa/verify` | `{mfaToken, code}` | `{accessToken, user}` + `rt` cookie |
| POST | `/auth/refresh` | refresh cookie + `X-Requested-With` header; **rotates** the token | `{accessToken}` + new cookie |
| POST | `/auth/logout` | revokes the token family | 204, clears the cookie |
| POST | `/auth/logout-all` | revokes all of the user's sessions | 204 |
| POST | `/auth/password/forgot` | `{email}` (always returns 202) | 202 |
| POST | `/auth/password/reset` | `{token, password}` | 204 |
| POST | `/auth/invite/accept` | `{token, name, password}` | `{accessToken}` |
| GET | `/auth/me` | — | user and permissions |
| POST | `/auth/mfa/setup`, `/auth/mfa/enable`, `/auth/mfa/disable` | TOTP enrolment | — |

### F.2 Public (read)

| Method | Path | Notes |
|---|---|---|
| GET | `/public/bootstrap` | settings (public subset), menus, announcement, consent config: one call per SSR request (cached) |
| GET | `/public/pages/by-path?path=/marquee-hire/weddings/` | published page with blocks and **resolved references** (products, testimonials, media) |
| GET | `/public/categories` · `/public/categories/:slug` | tree, plus category and SEO |
| GET | `/public/products?category=&q=&sort=&page=&limit=` | listing (cards only) |
| GET | `/public/products/:slug` | detail, related items, package components |
| GET | `/public/posts?category=&tag=&page=` · `/public/posts/:slug` | — |
| GET | `/public/galleries` · `/public/galleries/:slug` | — |
| GET | `/public/testimonials?featured=&eventType=` | — |
| GET | `/public/jobs` · `/public/jobs/:slug` · `/public/faqs?group=` · `/public/team` · `/public/logos?kind=` | — |
| GET | `/public/forms/:key` | form definition (no internal recipients) |
| POST | `/public/forms/:key/submissions` | Zod-validated against the definition; Turnstile token verified server-side; honeypot; rate limit 5/min/IP; `multipart` for files |
| GET | `/public/search?q=` | pages, products, posts (Mongo text index; Atlas Search optional) |
| GET | `/public/redirects/resolve?path=` | used by web middleware (also bulk `/public/redirects/active`, server-to-server with a key) |
| GET | `/public/sitemap.xml` · `/public/robots.txt` | generated |
| POST | `/public/404` | logs not-found paths (server-to-server) |

### F.3 Public commerce and payments

| Method | Path | Notes |
|---|---|---|
| POST | `/public/basket` | creates a basket and sets the httpOnly `bt` cookie |
| GET | `/public/basket` | current basket with server-computed totals |
| POST | `/public/basket/items` | `{productId, variantId?, qty}`, checking purchasable, min qty and case size |
| PATCH / DELETE | `/public/basket/items/:itemId` | — |
| PUT | `/public/basket/hire` | `{hireStart, hireEnd, fulfilment}`, checking lead time and blackout dates |
| POST | `/public/checkout` | `Idempotency-Key`; `{customer, address, terms:true, marketingConsent}` → creates the order and, depending on `onlinePaymentMode`, returns `{orderId, next:'redirect', redirectUrl}` or `{orderId, next:'confirmation'}` |
| GET | `/public/orders/:id/status?t=` | signed view token, used by the confirmation page |
| POST | `/public/payments/reference` | Pay Online: `{reference, amount, name, email, phone, address…}` → `{redirectUrl}` (hosted page) |
| GET | `/public/payment-requests/:token` | amount, reference, description (if open) |
| POST | `/public/payment-requests/:token/pay` | → `{redirectUrl}` |
| GET | `/public/payments/:id/return` | return-URL handler; **shows status only**, since the webhook is authoritative |
| POST | `/webhooks/payments/:provider` | signature-verified, raw body, deduplicated by `eventId`, idempotent state transitions |

### F.4 Admin (write) — representative endpoints

All support `GET` (list, filters, pagination), `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id` (soft) unless noted.

| Resource | Extra endpoints | perm |
|---|---|---|
| `/admin/pages` | `POST /:id/publish`, `POST /:id/unpublish`, `POST /:id/schedule {publishAt}`, `GET /:id/revisions`, `POST /:id/revisions/:v/restore`, `POST /:id/duplicate`, `POST /:id/preview-token` | `pages.*` |
| `/admin/posts`, `/admin/post-categories`, `/admin/tags` | publish, schedule, preview | `posts.*` |
| `/admin/products`, `/admin/categories` | `PATCH /reorder`, `POST /import` (CSV), `GET /export` | `catalogue.*` |
| `/admin/galleries`, `/admin/testimonials`, `/admin/team`, `/admin/jobs`, `/admin/faqs`, `/admin/logos`, `/admin/case-studies` | `PATCH /reorder` | `content.*` |
| `/admin/menus/:key` | `GET`, `PUT` (whole tree) | `menus.edit` |
| `/admin/settings/:key` | `GET`, `PUT` | `settings.edit` (commerce and payments: `admin`) |
| `/admin/media` | `POST /sign-upload` (Cloudinary signature), `POST` (register an uploaded asset), `PATCH /:id` (alt, caption, focal), `POST /:id/replace`, `DELETE /:id` (blocked if `usage.length`) | `media.*` |
| `/admin/forms` | `PUT /:key` | `forms.edit` |
| `/admin/submissions` | `GET ?formKey=&status=`, `PATCH /:id`, `GET /export.csv`, `DELETE /:id` (erasure) | `submissions.*` |
| `/admin/enquiries` | `PATCH /:id/status`, `POST /:id/notes`, `POST /:id/assign` | `enquiries.*` |
| `/admin/orders` | `PATCH /:id/status`, `POST /:id/notes`, `POST /:id/resend-email` | `orders.*` |
| `/admin/payments` | `GET`, `GET /:id`, `POST /:id/refund {amount, reason}` (Idempotency-Key) | `payments.view` / `payments.refund` |
| `/admin/payment-requests` | `POST` (generate and email a link), `POST /:id/cancel`, `POST /:id/resend` | `payments.request` |
| `/admin/redirects` | `POST /import` (CSV), `GET /export`, `POST /test {path}`, `GET /404s` | `seo.redirects` |
| `/admin/users` | `POST /invite`, `PATCH /:id/role`, `POST /:id/disable`, `POST /:id/reset-mfa` | `users.*` (superadmin) |
| `/admin/audit` | `GET ?actor=&entityType=&from=&to=` | `audit.view` |
| `/admin/email-templates` | `PUT /:key`, `POST /:key/test` | `settings.edit` |
| `/admin/dashboard` | `GET` (KPIs) | any |
| `/admin/cache/purge` | `POST {paths[]}` | `admin` |

The full **OpenAPI 3.1** specification will be generated from the Zod schemas (`zod-to-openapi`) during build and served at `/api/v1/docs` (admin-auth only).

---

## G. CMS module architecture

| Module | Entities | Key capabilities | Roles (edit) |
|---|---|---|---|
| **Pages and page builder** | pages, pageRevisions | Block library, drag-reorder, per-block visibility, surface and theme options, reusable "global sections" (e.g. the Team/Call strip used on many pages), draft, preview, publish, schedule, revisions | Editor+ |
| **Navigation** | menus | Mega-menu columns, featured image or CTA per dropdown, utility bar, footer columns | Editor+ |
| **Site settings** | settings | Branding, contact, hours, socials, SEO defaults, tracking IDs, consent texts, announcement bar | Admin+ (some Editor) |
| **Catalogue** | products, productCategories | Items, packages (components), variants, price ex VAT, price-on-request, purchasable toggle, case size, specs, related items; CSV import/export; bulk price update | Editor+ / Sales (view) |
| **Commerce rules** | settings.commerce | VAT rate, lead time, rental period, blackout dates, collection address, delivery enabled, online-payment mode | Admin+ |
| **Blog** | posts, categories, tags | TipTap editor, scheduled posts, featured image, SEO | Author (draft) / Editor (publish) |
| **Showcase** | galleries, caseStudies, testimonials, logos, awards, teamMembers | Ordering, featuring, event-type tagging, bulk image upload into an album | Editor+ |
| **Careers** | jobs, submissions(careers) | Open and close vacancies, private CV storage, retention | Editor+ / Admin |
| **FAQs** | faqs | Groups, ordering, reusable in the FAQ block | Editor+ |
| **Forms** | forms, submissions | Field builder, conditional logic, multi-step, recipients, autoresponders, Turnstile, CSV export, retention | Admin+ (build) / Sales (inbox) |
| **Enquiries (CRM-lite)** | enquiries, customers | Pipeline board, assignment, notes, AIO reference, link to payment requests | Sales+ |
| **Orders** | orders | Status workflow, confirmation and unavailability emails, printable pick list | Sales+ |
| **Payments** | payments, paymentRequests | Transactions, reconciliation, refunds, payment links | Sales (view, request) / Admin (refund) |
| **Media library** | media | Upload, folders, tags, alt text, focal point, usage, replace, safe delete | Author+ |
| **SEO** | seo (embedded), redirects, notFoundLogs | Per-entity SEO panel with SERP preview, redirect manager, 404 monitor, sitemap settings | Editor+ (Admin for redirects) |
| **Email templates** | emailTemplates | Editable subjects and bodies with merge tags | Admin+ |
| **Users and security** | users, refreshTokens, auditLogs | Invite, roles, MFA, session revoke, audit trail | Super Admin |

**Block definition contract** (`packages/shared/blocks/hero.js`):

```js
export const heroBlock = {
  type: 'hero',
  label: 'Hero',
  icon: 'image',
  schema: z.object({
    variant: z.enum(['image', 'video', 'slider']).default('image'),
    eyebrow: z.string().max(60).optional(),
    heading: z.string().min(1).max(120),            // rendered as H1 on the page's first hero
    subheading: z.string().max(240).optional(),
    media: MediaRefSchema,                           // required: alt enforced
    videoMedia: MediaRefSchema.optional(),
    overlay: z.number().min(0).max(80).default(30),
    ctas: z.array(CtaSchema).max(2).default([]),
    height: z.enum(['full', 'large', 'medium']).default('large'),
  }),
  defaults: { /* … */ },
};
```
The admin renders the editing form for each block from this schema and a small UI hint map. The web app's `BlockRenderer` validates with the same schema in development. **Adding a new section type is one schema file plus one React component**, with no database migration.

**H1 guarantee:** the first `hero` or `pageHeader` block renders the page H1. If there is none, the layout renders a visually styled H1 from `page.title`. CI lints published pages for exactly one H1.

---

## H. Authentication and security architecture

### H.1 Token model

| Token | Format | Lifetime | Storage | Notes |
|---|---|---|---|---|
| Access | JWT (HS256 with a 256-bit secret, or EdDSA), claims `sub`, `role`, `perms_v`, `sid`, `iat`, `exp`, `iss`, `aud` | **15 min** | **In memory** in the admin SPA (never localStorage) | Sent as a Bearer token |
| Refresh | Opaque random 256-bit string (**not** a JWT), SHA-256 hashed in the DB | **14 days sliding, 30 days absolute** | `Set-Cookie: rt=…; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Domain=api.marqueehire.ie` | **Rotated on every refresh**. Reusing a rotated token **revokes the whole family** (theft detection). |
| Preview | Signed JWT bound to `{entityType, id, version}` | 30 min | URL query | Read-only, noindex |
| Payment link | Random 256-bit token, stored hashed | Configurable (default 14 days) | URL path | Single use once paid |

- **CSRF:** the refresh and logout endpoints only accept the cookie with `SameSite=Strict`, a strict `Origin` check against the allowlist, and a custom header (`X-Requested-With`). Admin write calls use a Bearer header, which is not ambient, so they are not CSRF-able.
- **Silent refresh:** an Axios interceptor queues requests during refresh, and a single in-flight refresh promise prevents a stampede.
- **Password policy:** argon2id (m=64 MB, t=3, p=1), minimum 12 characters, checked against the HIBP k-anonymity range API [optional], no forced periodic rotation (NIST 800-63B).
- **Brute force:** per-IP and per-account rate limits, progressive lockout (5 failures → 15 min), generic error messages, and Turnstile on login after 3 failures.
- **MFA:** TOTP (RFC 6238), mandatory for superadmin and admin roles, with hashed recovery codes.
- **Session management:** users can see and revoke sessions, and a password change revokes all refresh tokens. `perms_v` invalidates access tokens after a role change.

### H.2 Application security controls (OWASP Top 10)

| Risk | Control |
|---|---|
| Broken access control | `authorize(perm)` middleware on every admin route; deny by default; ownership checks for Authors; IDs validated as ObjectId; tests for each role |
| Injection (NoSQL) | Mongoose `strictQuery`, Zod-parsed inputs only (no raw `req.body` to queries), rejection of `$`/`.` keys, no `$where` |
| XSS | React escaping; rich text sanitised **server-side** with `sanitize-html` using an allowlist (and DOMPurify in admin preview); strict **CSP** with nonces on web and admin; `HtmlEmbedBlock` restricted to admins and allowlisted iframe hosts |
| Security misconfiguration | Helmet (HSTS preload, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors 'none'` for admin); env validated at boot; no stack traces in production |
| Vulnerable components | Renovate/Dependabot, `npm audit` in CI, lockfiles, Node LTS |
| Auth failures | See H.1 |
| SSRF / uploads | Direct-to-Cloudinary signed uploads with an allowlist of formats and size limits; server-side MIME sniffing for CVs; CVs in a **private** folder with authenticated, short-lived delivery URLs |
| Data integrity | Webhook signature verification; idempotency keys; server-side price and total computation (client totals are never trusted) |
| Logging and monitoring | Audit log; pino plus Sentry; alerting on auth anomalies, webhook failures and 5xx rate |
| Rate limiting / DoS | Cloudflare WAF and bot rules; `express-rate-limit` backed by MongoDB, or Redis when scaling; body size limits (1 MB JSON, 10 MB multipart on careers only) |
| Secrets | Platform secret store; never in the repo; separate keys per environment; rotation runbook |
| CORS | Allowlist: `https://www.marqueehire.ie`, `https://admin.marqueehire.ie`, plus staging origins; `credentials: true` only for `/auth/*` |

### H.3 Role and permission matrix (default)

| Permission | Super Admin | Admin | Editor | Author | Sales | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| pages.edit / publish | ✅/✅ | ✅/✅ | ✅/✅ | — | — | 👁 |
| posts.edit / publish | ✅/✅ | ✅/✅ | ✅/✅ | own/— | — | 👁 |
| catalogue.edit | ✅ | ✅ | ✅ | — | 👁 | 👁 |
| menus / seo / redirects | ✅ | ✅ | ✅ / ✅ / — | — | — | 👁 |
| media.upload / delete | ✅/✅ | ✅/✅ | ✅/✅ | ✅/own | ✅/— | — |
| forms.build | ✅ | ✅ | — | — | — | — |
| submissions / enquiries | ✅ | ✅ | 👁 | — | ✅ | 👁 |
| orders.manage | ✅ | ✅ | — | — | ✅ | 👁 |
| payments.view / request / refund | ✅/✅/✅ | ✅/✅/✅ | — | — | ✅/✅/— | 👁/—/— |
| settings (site / commerce / tracking) | ✅ | ✅ | site only | — | — | — |
| users / roles / audit | ✅ | audit 👁 | — | — | — | — |

### H.4 Privacy and compliance
- **Consent:** categories (necessary, preferences, statistics, marketing); scripts are loaded only after consent; **Google Consent Mode v2** defaults to denied; consent records are stored (anonymous ID, timestamp, version).
- **Retention defaults [CLIENT]:** estimate and contact submissions 24 months, CVs 6 months, payment records 7 years (Irish Revenue requirement), audit log 2 years.
- **Data subject rights:** admin tools to export or erase a customer's data. Payments and orders are retained with PII minimised where the law requires them to be kept.
- **Data residency:** MongoDB Atlas in an EU region; Cloudinary EU data centre [verify plan]; email provider with an EU DPA.
- **PCI DSS:** hosted payment page or iframe fields only, giving **SAQ-A** scope. No PAN or CVV ever reaches our servers or logs.

---

## K. Media management strategy

| Concern | Approach |
|---|---|
| Storage and CDN | **Cloudinary** (equivalent options: ImageKit, or S3 + imgproxy). Folders: `aioeh/{pages,products,galleries,posts,team,brand}`, plus `aioeh-private/cv` (authenticated delivery). |
| Upload flow | Admin requests `POST /admin/media/sign-upload`; the API returns a signature (folder, allowed formats, max bytes, eager transformations); the browser uploads **directly** to Cloudinary; the admin calls `POST /admin/media` to register `publicId` and metadata; the API verifies the asset exists through the Cloudinary Admin API before saving. |
| Constraints | Images: JPG, PNG, WebP, AVIF, HEIC (converted), ≤ 25 MB, ≥ 1600 px wide recommended for heroes. Video: MP4 or WebM ≤ 200 MB. PDFs (brochures): ≤ 20 MB. **Alt text is required** before an image can be placed in published content. |
| Delivery | `f_auto,q_auto` plus `c_fill,g_auto` (or the focal point), with width breakpoints `[320, 480, 640, 768, 1024, 1280, 1600, 1920, 2560]` through a `CldImage` `srcset`/`sizes` helper. The LCP image uses `fetchpriority="high"` and is preloaded. Everything else uses `loading="lazy"` and `decoding="async"`. |
| Placeholders | `blurDataUrl` (a 16 px base64 transformation) and `dominantColor`, computed at registration |
| Hero video | Cloudinary video (`vc_auto`, adaptive streaming) or Vimeo Pro, muted, autoplay inline, poster image, disabled under `prefers-reduced-motion` and Save-Data |
| Usage tracking | On every entity save, the media refs are diffed and `media.usage` is updated. Delete is blocked while an asset is in use, and an "unused media" report supports clean-up. |
| Replace | Re-upload to the same `publicId` with invalidation, so URLs stay stable |
| Migration | Script pulls all **774** WP media items (`/wp-json/wp/v2/media`, paged) → uploads to Cloudinary with `public_id` derived from the original filename → stores `legacyUrl` → rewrites in-content image URLs during content import. Old `/wp-content/uploads/*` URLs get a **wildcard 301 rule** to the Cloudinary-delivered asset (or the hosting page) to keep image search equity. |
| Backups | Cloudinary backup add-on, or a nightly sync of originals to S3-compatible cold storage [CLIENT budget] |
