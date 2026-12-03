# 04 — SEO Migration, Payment Strategy, Delivery Plan, Risks & Open Questions

Deliverables **I** (SEO migration), **J** (payments) and **L** (milestones and testing), plus content migration, risks and the consolidated **client approval list**.

---

## I. SEO migration strategy

### I.1 Objectives
1. **Zero loss of indexed equity:** every one of the 272 live URLs, plus known legacy URLs, resolves in **one hop** to a 200, a relevant 301 target, or a deliberate 410.
2. **Fix the baseline defects** found in the audit: no meta descriptions, missing H1s, junk URLs, duplicate pages, an empty privacy policy.
3. Lift local-search visibility for "marquee hire + {county}" and "wedding marquee Ireland" style queries.

### I.2 URL policy (summary of the mapping CSV)

| Content | Policy | Count |
|---|---|---|
| Home, service pages under `/marquee-hire/*`, contact, legal, `/receive-an-estimate/`, galleries | **Keep URL unchanged** | ~25 |
| Products `/product/{slug}/` | **Keep unchanged.** This avoids 124 redirects, and products can sit in more than one category. | 124 |
| Product categories `/product-category/product-hire/{cat}/` | 301 → `/product-hire/{cat}/` (3 slugs tidied: `bar-accessories`, `catering-equipment`, `miscellaneous`) | 12 |
| Duplicate catalogue entry pages (`/shop/`, `/equipment-hire/`) | 301 → `/product-hire/` | 2 |
| Posts at root `/{slug}/` + 4 news-like pages | 301 → `/news/{slug}/` (5 numeric or placeholder slugs cleaned up) | 51 |
| Testimonial singles `/testimonial/*` | 301 → `/testimonials/` (thin pages) | 39 |
| `/company/` → `/about-us/`, `/company/testimonials/` → `/testimonials/`, jobs → `/careers/{slug}/`, `/long-term-hire/` → `/marquee-hire/long-term-hire/` | 301 | 8 |
| Payment URLs (`/online-payments/`, `/payment_form/payment-form/`) | 301 → `/pay-online/` | 3 |
| WP archives (`/category/*`, `/tag/*`), `/banner/2429/` | 301 → `/news/` or `/` | 5 |
| `/test-page/` | **410 Gone** | 1 |
| Legacy 2011 sitemap URLs | 301 to the correct target (fixes a current redirect that wrongly points at a gallery) | 4 |
| `/wp-content/uploads/*` images | Wildcard 301 → migrated media URL | 774 assets |
| `/wp-admin/*`, `/wp-login.php`, `/feed/`, `/?s=`, `/?add-to-cart=` | 410, or 301 → `/` (feed → `/news/`); search → `/search?q=` | patterns |

**[CLIENT] decisions inside the CSV**, marked `[CLIENT]` in its `action` column: closed job ads (301 or 410), COVID-era content, thin news posts (keep, merge or prune), the €0 "price on request" items, and the duplicate starter-fork product.

### I.3 On-page and technical SEO in the new build

| Area | Implementation |
|---|---|
| Rendering | SSR HTML; one `<h1>`; semantic landmarks; internal links as real `<a href>` |
| Metadata | Every routable entity has an SEO panel. Defaults: `{Title} | All in One Event Hire`, a description from the excerpt or first block, and a warning when either is missing. |
| Canonicals | Self-referencing absolute canonicals; strip tracking parameters; paginated lists canonicalise to themselves (no "view all") |
| Robots | noindex on basket, checkout, confirmation, pay, preview, search results and thank-you pages; `robots.txt` disallows `/basket`, `/checkout`, `/pay`, `/api`, `/admin`, `/__preview` |
| XML sitemaps | `/sitemap.xml` index → `pages`, `products`, `categories`, `posts`, `galleries`, `jobs`, each with an accurate `lastmod`; regenerated on publish; submitted in GSC; **the old static `sitemap.xml` is replaced** |
| Structured data | `Organization` + **`LocalBusiness`** (Wexford head office: NAP, opening hours, geo, sameAs socials), `Service` on service pages, `Product`/`Offer` (EUR, ex-VAT price with `valueAddedTaxIncluded:false`, or omitted for price-on-request), `BreadcrumbList`, `Article` (news), `FAQPage`, `ImageGallery` where useful. **No self-serving `Review`/`AggregateRating` markup on LocalBusiness** (not eligible for rich results under Google policy). |
| Images | Descriptive file names on migration; required alt text; responsive AVIF/WebP; image sitemap entries for galleries |
| Performance | CWV budgets enforced in CI (Lighthouse CI); CDN caching; font subsetting; no jQuery or carousel bloat |
| Internal linking | Service ↔ related products, gallery ↔ service, posts → services; breadcrumbs everywhere |
| Local SEO [CLIENT] | Confirm NAP consistency (the site lists "Dublin" and "Wexford" with the same phone number); align the Google Business Profile; consider county landing pages only if the business genuinely serves them, with unique content and no doorway pages |
| Hreflang | Not needed (single locale, en-IE) |

### I.4 Migration runbook

**Pre-launch (T-6 to T-1 weeks)**
1. **Benchmark:** export GSC (16 months of pages and queries), GA4 landing pages, and backlinks (Ahrefs, Semrush or GSC links) [CLIENT access]. Rank URLs by clicks and links, then hand-verify the top 50 redirect targets.
2. Full crawl of the live site (Screaming Frog), already partially done: see the CSV.
3. Load redirects into the CMS redirect manager from the CSV (bulk import).
4. **Automated redirect test:** a script requests every old URL against staging and asserts the expected code, target and hop count (≤ 1). It runs in CI.
5. Crawl staging: no 4xx internal links, no redirect chains, one H1, unique titles and descriptions, canonicals correct, noindex where intended. Staging itself is protected (basic auth plus `X-Robots-Tag: noindex`).
6. Content parity check: word count and headings per migrated page vs the source (a script using the crawl data).

**Launch day**
7. Lower DNS TTL 48 h beforehand → deploy → switch DNS / Cloudflare origin → smoke tests → keep `www` canonical (apex 301 to www, which already exists) → HTTPS / HSTS check.
8. Submit the new sitemap in GSC; inspect the top 20 URLs; keep the old `wp-sitemap.xml` path 301ing to the new index.
9. Keep **old WordPress available read-only on a private hostname** for 90 days for reference and rollback.

**Post-launch (12 weeks)**
10. Daily for 2 weeks, then weekly: GSC coverage and crawl errors, the CMS 404 log (create redirects), CWV field data, rankings for the top 30 queries, and conversion tracking (estimate submissions, Pay Online, orders).
11. Keep redirects in place **permanently**, or for at least 12 months.

### I.5 Content migration approach

| Source | Extraction | Transform | Load |
|---|---|---|---|
| Pages (37), posts (47) | WP REST `?context=edit`, which needs an application password [CLIENT/Graphedia], or the public `rendered` HTML | HTML → sanitise → TipTap JSON; theme shortcodes and landing layouts mapped **by hand** into blocks for the ~10 key pages | `tooling/migrate/*.js` → API (idempotent upsert by `legacyId`) |
| Products (124), categories (12) | WC REST v3 (needs consumer keys [CLIENT]) or the Store API (already readable publicly: prices, images, categories confirmed) | Prices → integer cents ex VAT; "Case Size" → `caseSize`; €0 → `priceOnRequest` | Upsert |
| Testimonials (39), galleries (7), banner | Not exposed in REST, so a WP-CLI or DB export from the host [CLIENT/Graphedia], or an HTML scrape of the rendered pages as a fallback | Map to collections | Upsert |
| Media (774) | WP REST media | Cloudinary upload, `legacyUrl` | `media` collection |
| Gravity Forms #2 | Field list (documented in `01-…` §5) | Recreated in the form builder | `forms` |
| Historical GF entries / Woo orders | **Not migrated by default.** Exported to CSV for the client's records [CLIENT]. | — | — |

**Copywriting:** the brief calls for a premium tone, and much of the current copy is from 2010–2018. A copy refresh for the ~12 key pages is **[CLIENT] scope**: in-house, agency or copywriter.

---

## J. Payment integration strategy

### J.1 What we know (evidence) vs don't know

| Item | Status | Evidence |
|---|---|---|
| WooCommerce checkout gateways | **None enabled** | Checkout shows "no available payment methods"; Store API `payment_methods: []` |
| Pay-by-reference form | Live (Graphedia custom plugin `wp-payments-quickpay-multiform`) | Form posts to `admin-ajax.php` (`action=payments_form`); fields: amount ≥ €10, name, email, AIO reference, address, Eircode, message |
| **Which gateway processes Pay Online payments** | **UNKNOWN** | The redirect target is only known after a server-side submission. The plugin slug mentions "quickpay", which is **not** confirmation of any provider. |
| Merchant acquirer, contract terms, fees, settlement account | Unknown | Client finance |
| Whether card payments are also taken by phone or terminal (e.g. an in-office POS) | Unknown | The WooCommerce POS catalogue namespace is present, so this is worth asking |
| Refund practice, deposit policy, balance due dates | Unknown | Client operations |

**→ Step 1 (Phase 0): confirm with the client and Graphedia** the gateway and acquirer currently used, provide sandbox credentials, and confirm whether the merchant relationship must be kept (contract lock-in) or a new provider can be chosen. **No gateway is assumed in this plan.**

### J.2 Architecture: provider-agnostic adapter

```js
// services/api/src/payments/PaymentProvider.js  (interface, JSDoc)
/**
 * @typedef {Object} PaymentProvider
 * @property {(p:{paymentId, amountCents, currency, reference, description, customer, returnUrl, cancelUrl, metadata}) => Promise<{providerRef, redirectUrl?, clientSecret?}>} createSession
 * @property {(req:{rawBody:Buffer, headers:Object}) => Promise<{eventId, type, providerRef, status, amountCents, raw}>} verifyAndParseWebhook
 * @property {(providerRef:string) => Promise<{status, amountCents}>} getStatus      // reconciliation / return URL
 * @property {(p:{providerRef, amountCents, reason, idempotencyKey}) => Promise<{refundRef, status}>} refund   // optional capability
 * @property {(p:{providerRef}) => Promise<void>} [capture]                          // if auth-then-capture supported
 * @property {{refunds:boolean, authCapture:boolean, hostedPage:boolean, embeddedFields:boolean, applePay:boolean}} capabilities
 */
```
`config.payments.provider` selects the adapter. The admin UI hides refund and capture actions the provider doesn't support.

**Hard requirements for whichever gateway is chosen** (also the evaluation criteria if the client wants a recommendation):
EUR · **SCA / 3-D Secure 2** (PSD2) · **hosted payment page or hosted fields (keeps us at PCI SAQ-A)** · signed webhooks or server notifications · API refunds · test sandbox · Apple Pay / Google Pay (nice to have) · payouts to an Irish IBAN · acceptable fees.

### J.3 Payment flows

**Flow 1 — Pay by reference (replaces the current Pay Online)**
```
Customer form (ref ^AIO, amount ≥ min, details, consent)
  → POST /public/payments/reference  [zod, Turnstile, rate-limit, Idempotency-Key]
  → payments{status:'created', purpose:'reference'} → provider.createSession → 302 hosted page (SCA)
  → return URL shows "processing…" and polls GET status
  → WEBHOOK (authoritative): verify signature → dedupe eventId → transition created→succeeded/failed
  → emails: customer receipt + office notification (reference, amount, payer)
  → admin: Payments list, filter by reference; links to the enquiry if aioReference matches
```
**Flow 2 — Staff payment-request link (recommended addition):** staff set reference, amount and email in the CMS → the customer receives `/pay/{token}` with the amount locked → same as Flow 1 → the request is marked paid. This removes typos in reference and amount and makes reconciliation automatic.

**Flow 3 — Online order checkout (packages and products).** **The business model must be chosen [CLIENT]:**

| Option | How it works | Pros | Cons |
|---|---|---|---|
| **A. Request to book (no upfront payment)** | Order is submitted as "pending confirmation"; once stock is confirmed, staff send a Flow 2 payment link | Matches the current "office confirms availability" rule; no refunds for unavailable stock | Extra step for the customer |
| **B. Pay now, refund if unavailable** | Full payment at checkout | Simplest UX, cash up front | Refund handling, fees on refunds, unhappy customers if stock is unavailable |
| **C. Authorise now, capture on confirmation** | Card authorised at checkout, captured when staff confirm | Best of both | Gateway must support auth/capture; authorisations expire (~7 days), which conflicts with bookings made far ahead |

*Recommendation:* **A for v1** (aligned with the current operating rule and lowest risk), with a settings switch to enable **B or C** once availability is managed in the system (phase 2 inventory).

**Order rules (configurable in settings):** prices ex VAT plus VAT 23% (the server computes totals); minimum lead time 48 h; rental period 72 h; blackout dates; collection from Clonard, Wexford by default; delivery as "request a quote"; breakage policy shown at checkout; T&Cs version recorded on the order.

### J.4 Reliability and compliance
- The webhook is the **source of truth**; the return URL never marks a payment as paid.
- `webhookEvents` deduplication, plus idempotent state machine transitions (`created → pending → succeeded | failed`; `succeeded → refunded | partially_refunded`).
- **Nightly reconciliation job** compares provider transactions with `payments` and alerts on any mismatch.
- Amounts are always computed or validated on the server. A Pay Online amount has min and max limits (max is configurable, to prevent fat-finger errors).
- Receipts include VAT details if the client issues VAT receipts [CLIENT: confirm VAT number display and invoice requirements].
- Card data is never logged. Webhook payloads are stored with PII redacted.

---

## L. Development milestones

Indicative sequencing for a team of 1 tech lead/full-stack, 1 front-end, 0.5 designer, 0.5 QA. Durations are **estimates to be confirmed once the open questions are answered**.

| Phase | Scope | Exit criteria | Est. |
|---|---|---|---|
| **0. Discovery close-out** | Answer the open questions; gateway confirmation; GSC/GA4 access; WP admin/DB export; brand assets; copy plan | Signed-off SRS, sitemap, URL map | 1–2 wks |
| **1. UX & design system** | Wireframes for key templates → hi-fi Figma (desktop and mobile); design tokens; admin UI kit; accessibility review | Client sign-off on Home, Service, Product, Checkout, Estimate | 3–4 wks |
| **2. Foundations** | Monorepo, CI/CD (lint, test, build, preview environments), environments (dev, staging, prod), Atlas, Cloudinary, Sentry; API skeleton; auth (JWT, refresh rotation, MFA); users and roles; audit log; media library | Staff can log in, manage users and upload media on staging | 2–3 wks |
| **3. CMS core** | Pages and block engine (≈20 blocks), revisions, preview, publish and schedule; menus; settings; SEO panel; redirects and 404 log; sitemap and robots | An editor builds a full page on staging without developer help | 3–4 wks |
| **4. Public site** | SSR app, layout and mega-menu, all block components, service pages, galleries, testimonials, news, careers, FAQs, legal, search, cookie consent with Consent Mode | Templates pass the design QA, a11y and Lighthouse budgets | 3–4 wks |
| **5. Catalogue & commerce** | Products, packages, categories (admin and public), basket, hire dates, checkout (option A/B/C), orders workflow, emails | End-to-end order on staging | 2–3 wks |
| **6. Forms, enquiries & payments** | Form builder, estimate/contact/careers forms, enquiries pipeline; payment adapter for the **confirmed** gateway (sandbox), Pay Online, payment links, webhooks, refunds, reconciliation | Sandbox payments with SCA succeed, fail and refund correctly; webhooks are idempotent | 2–3 wks |
| **7. Migration & SEO** | Migration scripts (content, products, media), manual block mapping of key pages, redirect import, automated redirect tests, content parity check, copy entry | 100% of the URL map passes; content signed off | 2 wks (parallel with 5–6) |
| **8. QA, UAT & hardening** | Full regression, cross-browser and device, a11y audit, performance, security testing (ZAP and a manual pen test), load test, UAT with office staff, training and CMS user guide | UAT sign-off; no open P1/P2 | 2–3 wks |
| **9. Launch & hypercare** | Go-live runbook, DNS cutover, monitoring, GSC submission; 4 weeks of hypercare; 12 weeks of SEO monitoring | Stable KPIs vs the baseline | 1 wk + 4 wks |

**Approximate total: 20–26 weeks** elapsed, with phases 5–7 partly in parallel.

## L.2 Testing strategy

| Level | Tooling | Scope and targets |
|---|---|---|
| Static | ESLint, Prettier, `// @ts-check` + `tsc --noEmit` on JSDoc | CI gate on every PR |
| Unit | **Vitest** | Services (VAT and totals, lead-time rules, slug and redirect logic, permission checks, token rotation), Zod schemas, utilities; ≥ 80% on `services/` |
| API integration | **Supertest + mongodb-memory-server** | Every endpoint: auth and RBAC per role (forbidden-path tests), validation errors, pagination, idempotency, webhook signature and dedupe |
| Component | **React Testing Library** + Vitest | Blocks, forms (validation, conditional fields), basket, admin editors |
| End-to-end | **Playwright** (`--trace off` by default) | J1–J7 journeys on staging: estimate submit, order checkout, Pay Online with the **gateway sandbox**, payment link, editor publish and preview, redirect spot-checks |
| Accessibility | axe-core in Playwright + manual (NVDA/VoiceOver, keyboard-only) | WCAG 2.2 AA; zero serious or critical axe violations |
| Visual regression | Playwright screenshots (key templates × 3 breakpoints) | Prevents design drift |
| Performance | **Lighthouse CI** budgets; WebPageTest on staging; CWV RUM after launch | LCP < 2.5 s and CLS < 0.1 on a mid-tier mobile profile |
| SEO | Redirect verifier (CSV-driven), staging crawl (Screaming Frog), JSON-LD validation (Schema.org validator / Rich Results Test), H1 and meta linter | 100% of redirects pass; no chains |
| Security | `npm audit` / Dependabot, OWASP ZAP baseline in CI, a manual pen test before launch, header checks (securityheaders.com), dependency licence check | No high or critical findings open at launch |
| Load | k6: 200 concurrent users browsing and 20 checkouts/min against staging | p95 API < 300 ms (cached public < 100 ms) |
| Payments | Gateway test cards: success, decline, SCA challenge, timeout, duplicate webhook, out-of-order events, partial refund | All state transitions verified |
| UAT | Scripted scenarios for office staff and editors | Sign-off sheet |

---

## Risk register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|:-:|:-:|---|
| R1 | **Payment gateway unknown** or locked into a merchant contract with a provider that lacks APIs, webhooks or hosted pages | Med | High | Confirm in Phase 0; adapter pattern; fallback of a hosted payment-link product from the acquirer |
| R2 | **SEO traffic drop after migration** | Med | High | SSR, a 1:1 URL policy where possible, a tested redirect map, GSC benchmark, post-launch monitoring, old site kept for rollback |
| R3 | No GSC/GA4 access, so redirect priority is blind | Med | Med | Request access in Phase 0; otherwise prioritise by crawl data and backlinks tools |
| R4 | Custom post types (testimonials, galleries) not exportable through REST | High | Low | DB or WP-CLI export from the host, or an HTML scrape fallback |
| R5 | Scope creep into a full booking and inventory system | Med | High | v1 is "request to book"; inventory and availability is a phase 2 with its own estimate |
| R6 | Content and photography not ready (premium design needs premium imagery) | High | High | Content plan and photography brief in Phase 1; launch with the best existing images, curated |
| R7 | Client editors break the design | Med | Med | Constrained blocks, image-ratio enforcement, alt and SEO warnings, preview, revisions, training |
| R8 | Font licensing (Karbon) cost or terms | Low | Low | OFL alternatives (Option B or C) |
| R9 | GDPR non-compliance (empty privacy policy, pixels before consent) | High (today) | High | Consent Mode v2, script gating, client to supply the privacy policy (legal review) |
| R10 | Email deliverability (estimates landing in spam) | Med | Med | Dedicated provider, SPF/DKIM/DMARC on the sending domain, monitoring |
| R11 | Domain and email split (`marqueehire.ie` site vs `allinoneeventhire.ie` email) | Low | Med | Confirm which domain is primary and which sends email; align DNS ownership |
| R12 | Third-party dependency on Graphedia for exports and DNS | Med | Med | Early, formal handover request (credentials, DB dump, DNS access) |
| R13 | Custom-build TCO vs off-the-shelf CMS | Med | Med | Clean modular architecture, documentation, tests; maintenance retainer [CLIENT] |
| R14 | SSR adds operational complexity compared with a static SPA | Low | Med | Single Node runtime, CDN caching, health checks, autoscaling |

---

## Open questions / items requiring client approval

### Business and commercial
1. **Payment gateway:** which provider and acquirer process "Pay Online" today? Can we have sandbox credentials? Is there a contract that must be kept? *(Blocking for J)*
2. **Online ordering model** for packages and products: A) request to book, B) pay now, or C) authorise and capture? *(Recommendation: A)*
3. Should **all 118 purchasable products** stay orderable online, or only Party Packages ("Order Online"), with other items enquiry-only?
4. **Delivery:** collection-only online (current rule), or delivery zones and fees? Which county and rate rules apply?
5. Hire-period rules: is 72 h standard for all products? Is 48 h notice still correct? Any blackout periods (e.g. Christmas)?
6. Deposit and balance policy for marquee bookings (percentages, due dates) — affects Pay Online copy and payment links.
7. What is the **AIO reference** format (e.g. `AIO12345`)? Is it generated by an external quoting or accounts system? Which system (Xero, Sage, a hire-management system)? Is integration wanted?
8. Should customers be able to create **accounts** (order history), or is guest checkout enough? *(Recommendation: guest only for v1)*
9. Is a **live availability / inventory** system wanted (phase 2)?
10. Are **historical** Woo orders and Gravity Forms entries needed in the new system, or just a CSV archive?

### Content, brand and design
11. Brand: keep the **purple** identity (refined palette proposed), or rebrand? Please provide logo source files and guidelines.
12. Typography: license **Karbon** (Option A) or use the free alternatives (B or C)?
13. Photography and video: is a new shoot planned? Are there drone or hero videos? Usage rights for all existing images?
14. Copy: who refreshes the copy for the ~12 key pages (client, agency or copywriter)?
15. **Navigation labels and order** (the audience-led proposal in `02-…` §B).
16. Add a **Real Events / Case Studies** section (Fews pattern)? Brochure PDFs and lead-gated downloads?
17. Testimonials: are we allowed to keep publishing names and locations? Do you want photos?
18. News archive: keep all 51 items, prune thin ones, or merge? Handling of COVID-era pages?
19. Careers: are the 4 roles from 2019 still open (301 or 410)?
20. Awards and accreditations to display (Irish Wedding Awards 2019 and 2020 finalist, insurance, H&S), with artwork.

### Legal and compliance
21. **Privacy Policy** (currently empty) and full **hire Terms & Conditions**: to be supplied or approved by the client and their legal adviser.
22. Data retention periods (submissions, CVs, audit log).
23. VAT number and invoice or receipt requirements on payment emails.
24. Which tracking is wanted at launch (GA4, Meta Pixel, Google Ads conversion)? Are any IDs to be replaced?

### Access and technical
25. **Google Search Console and GA4** access (benchmarking and migration monitoring).
26. **WordPress admin + database export** (or host access) and **WooCommerce API keys**, plus confirmation that Graphedia will cooperate with the handover.
27. **DNS** control (Cloudflare or registrar) for marqueehire.ie and allinoneeventhire.ie; which domain is primary for the site and for sending email.
28. Hosting budget and preference (managed PaaS vs AWS); Cloudinary plan tier; email provider preference.
29. CMS on a subdomain (`admin.marqueehire.ie`) vs `/admin`? *(Recommendation: subdomain)*
30. Who are the CMS users (count and roles), and is MFA acceptable for them?
31. NAP: "Dublin" and "Wexford" show the same number. Is there a Dublin location or number?
32. Agency preference on JavaScript vs TypeScript (the brief says JS; JSDoc + `@ts-check` is proposed).

---

## Next steps (once approved)
1. The client answers the **blocking** questions: 1, 2, 11, 21, 25, 26.
2. Freeze the SRS, sitemap and URL map → start Phase 1 (design).
3. In parallel: request exports and credentials from Graphedia, and set up the repo, CI and environments (Phase 2 can begin once the stack is agreed).
