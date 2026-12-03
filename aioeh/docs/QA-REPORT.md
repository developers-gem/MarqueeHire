# QA report

**Date:** 3 December 2026. This covers Phase 7 and the Phase 8 integration audit, re-run in full after the move to one Next.js application.
**Build:** the current working tree. It is **not yet committed or pushed: there is no remote repository yet** (see §7).
**Environments tested:**
- **Local:** the Next.js production build (`next build && next start`) on Node 22.23 against MongoDB 8.0.12.
- **Staging rehearsal:** the Docker image, Caddy (internal TLS), a self-hosted MongoDB with authentication, and the backup container, all run on the same machine.

**Verdict: not yet ready to declare complete.** The software meets 8 of the 10 acceptance criteria in testing. Two are blocked on information from the client:
- **payments:** the real provider is still unknown;
- **URL preservation:** confirmation against the Google Search Console data is pending.

There is also a short list of go-live prerequisites: legal content, credentials, servers and DNS (§7). Nothing below has been marked as passing without a test that proves it.

---

## One Next.js application (3 December 2026)

The project was rebuilt from three separate apps into one Next.js 16 application:
- the React Router + Express website;
- the Vite admin SPA;
- the Express API.

The website, CMS (`/admin`) and API (`/api`) are now one codebase, one build, one process and one Docker image. Express and its middleware packages (helmet, cors, multer, express-rate-limit, cookie-parser, compression, pino-http) were removed. A small native HTTP kernel (`src/server/http`) replaces them. All tests were re-run against the new application with **no test weakened**: the same API assertions, the same e2e journeys, and the same SEO and URL checks.

| Check | Before (three apps) | After (one Next.js app) |
|---|---|---|
| API tests (security, OWASP, payments, RBAC, contract, integrity…) | 198 / 198 | **198 / 198** |
| Component tests (Vitest) | 26 / 26 | **26 / 26** |
| Shared tests | 12 / 12 | **12 / 12** |
| End-to-end (Playwright, 9 suites) | 69 pass, 4 skipped, 0 fail | **69 pass, 4 skipped, 0 fail** (Firefox/WebKit not installed here; CI runs all three) |
| SEO validator (219 URLs, raw HTML) | 0 errors, 16 warnings | **0 errors, 16 warnings** |
| Legacy URL map (321 URLs) | 321 PASS | **321 PASS**, all one hop |
| `npm audit` | 0 | **0** |
| Data integrity | 0 broken | **0 broken** |
| Docker image | two images (api, web), 1.29 GB uncompressed | **one image, 430 MB** |
| Deployment rehearsal | passed | **passed again**: deploy, second deploy, automatic rollback of a crashing release, manual rollback, restore drill (1,294 documents) |

**What changed for operators:**
- one service (`app`) in Compose;
- one env file (`app.env`);
- the CMS at `https://www.marqueehire.ie/admin` instead of an `admin.` subdomain;
- one image `aioeh` in CI/CD.

**Performance trade-off (honest):**
- Pages are now rendered on every request, because each response carries its own CSP nonce and CMS edits must show immediately. The previous web server reused rendered HTML for 30 seconds.
- On the same 4-vCPU container, with 20 concurrent clients:

  | Page | Before | Now |
  |---|---|---|
  | Homepage | 835 req/s (from the reuse cache) | **≈44 req/s** (p50 435 ms) |
  | Product page | — | **≈76 req/s** (p50 251 ms) |
  | Website product API | — | **≈220 req/s** (p50 88 ms) |

  Without its cache the old homepage did 68 req/s, so per-render cost is similar.
- 44 pages a second is about 3.8 million page views a day, far above this site's traffic. Under a traffic spike, however, the new build has less headroom than the old cache gave.
- Options if needed: more vCPUs, or a CDN for static assets and media. See DEPLOYMENT.md, Performance.
- Raw output: [`qa/evidence/09-load-test.txt`](qa/evidence/09-load-test.txt).

---

## Phase 8: system integration audit (final)

**Method:** a review of the whole repository, plus four new automated audits that run in CI and stay with the project:

| New audit | What it proves | Result |
|---|---|---|
| `tests/contract.test.js` | Every HTTP call in the website and admin (149) matches a registered API route, including generic collection calls | ✅ 0 missing integrations |
| `npm run check:integrity` + `tests/integrity.test.js` | Every cross-collection reference resolves: products ↔ categories, media in all content and page blocks, menus → pages, enquiries/quotes/orders/payments ↔ customers, users ↔ roles, one-hop redirects, order totals = successful payments. The test also proves the checker detects each kind of breakage. | ✅ 0 broken references (after fixes) |
| `tests/e2e/sweep.test.mjs` | Every admin screen, plus a real record in each of the 11 collections, and all 219 public pages, opened in a browser: no uncaught errors, console errors or failed API calls; every page hydrates; admin usable at 390 and 768 px | ✅ |
| `tests/e2e/integration.test.mjs` | The 10 integration requirements, end to end (table below) | ✅ |

**Issues found and fixed in Phase 8:**

| # | Area | Issue | Fix |
|---|---|---|---|
| P1 | Database relationships | 2 posts and 1 gallery referenced images that were never migrated (already 404 on the old site). The admin requested them and got 404s. The first integrity check missed them because it only recognised `m_` ids. | The seed now removes references to missing media and logs each. The checker detects media by field name. Integrity is 0. |
| P2 | Responsive (CMS) | At 390 px, 5 admin screens scrolled sideways (by up to 429 px), and Orders also did at 768 px. Causes: tab rows couldn't scroll, grid cards didn't shrink, and `sr-only` table labels escaped their scroll containers. | Fixed in the shared components and CSS. The sweep checks every screen at both widths. |
| P3 | Security / availability | The management API rate limit was per IP, so staff in one office (one public IP) could throttle each other | The limit is per signed-in user (per IP when anonymous; forged tokens can't create buckets). Tested. |
| P4 | Performance | The SSR homepage peaked at 68 req/s (p50 281 ms): every visitor re-rendered identical HTML | A 30-second page micro-cache gave 835 req/s. **Superseded:** the Next.js build renders per request (≈44 req/s; see the section above). |
| P5 | SEO | 36 titles over 70 characters and 60 descriptions over 160, caused by the template appending the brand to already-long titles | The brand suffix is added only when the title fits (≤ 65 characters); descriptions are clipped at a word boundary. Warnings went from 105 to 16, all editorial (PENDING-APPROVALS C18). |
| P6 | Resilience | If the website started before the API, legacy redirects returned 404 for up to 60 seconds | Retries until the rules load. In the Next.js build both run in one process; the proxy retries on the next request. |
| P7 | Resilience | A failure to write the media resize cache (full or read-only disk) returned 500 for every image | The cache is best-effort, so images are always served. Proven in containers. |
| P8 | Test hygiene | A failed admin journey could leave test content live | An `after()` safety net deletes anything the run created |

**Integration requirements, verified:**

| Requirement | Evidence |
|---|---|
| Frontend uses the production API architecture | Server components call the API in-process (same routes, validation and cache), and the browser calls `/api/v1` on the same origin. No internal address appears in HTML. The contract test covers every call in `src/web`, `src/admin` and `src/app`. |
| CMS changes update public pages dynamically | Page publish, product edit, settings and menu changes all appear on the live site without a deploy (admin + integration e2e). Pages render per request and the API cache is cleared on publish. |
| MongoDB persists all content | Every write is read back through the API; integrity is 0 across 39 collections; the restore drill passed (Phase 7) |
| Media uploads work | Upload → alt text → product image → rendered with `srcset`/`alt` → in-use media cannot be deleted (409) |
| SEO metadata renders correctly | `seo:validate` 219/219, 0 errors; SEO e2e checks pages with JavaScript disabled |
| Navigation is dynamically manageable | A footer link added in the CMS appears on the site and disappears when removed (integration e2e). Every menu link resolves (integrity). |
| Products and categories are connected | Product created in Glassware → listed and breadcrumbed there → moved to Cutlery → listings follow. No product without a valid category. |
| Enquiries are stored and manageable | Website submission → `ENQ-YYYY-NNNNNN` → status change in the CMS (integration e2e + API tests) |
| Orders and payments are integrated | Each payment's order exists and lists it; amount paid = successful payments (integration e2e). Sandbox checkout and payment journeys pass. |
| Authentication and permissions are enforced | 401 and 403 on every protected route (registry-generated test), session revocation, per-user limits, customer documents token-gated |

**Final run (Next.js build, 3 December 2026):**
- 198 API + 26 component + 12 shared tests pass;
- 73 e2e tests: 69 pass, 0 fail, 4 skipped (Firefox and WebKit, not installed here);
- npm audit 0;
- integrity 0;
- SEO 0 errors.

Raw logs are in [`docs/qa/evidence/`](qa/evidence/README.md). The acceptance status below is unchanged: payments and Search Console data remain blocked on the client ([PENDING-APPROVALS.md](PENDING-APPROVALS.md)).

---

## 1. Final acceptance criteria

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | All approved pages are functional | ✅ **Pass** | <ul><li>All 219 sitemap URLs return 200 with server-rendered content.</li><li>Every internal link on every page resolves.</li><li>Client-side navigation renders the same H1 as a full load for every route type (`e2e/navigation`); a critical bug here was found and fixed, see §4.</li><li>Browser journeys pass: menu, search, forms, basket, checkout, gallery, carousel.</li></ul>Content caveat: the privacy policy is an explicit "content required" notice (§7). |
| 2 | All CMS modules work | ✅ **Pass** | <ul><li>API tests cover CRUD, publish and RBAC on all 11 collections, the page builder, section library, media, menus, settings, forms, SEO, users, roles, audit, enquiries, quotes, customers, orders and payments.</li><li>Browser journeys (`e2e/admin`, 12 tests): sign-in; build and publish a page; draft privacy and preview; media upload; FAQ CRUD; **product create → live → edit price and SEO → delete**; settings change; enquiry → quote; **404 monitor → 301**; forgot password.</li></ul> |
| 3 | All content is database-driven | ✅ **Pass** | Every page, menu, setting, product, post and redirect is served from MongoDB through the API. Editing in the CMS reaches the website without a deploy (proven in the admin e2e). |
| 4 | Images upload and display correctly | ✅ **Pass** for local storage · ⚠️ **Cloudinary unverified** | <ul><li>Upload, validation (SVG, disguised and oversized files refused), WebP conversion, responsive `srcset` and lazy loading are tested.</li><li>0 images without `alt` across 219 pages.</li><li>The Cloudinary provider is implemented but has not been run against a real account, because there are no credentials. Verify on staging once `CLOUDINARY_URL` is set, or stay on local storage.</li></ul> |
| 5 | SEO metadata works | ✅ **Pass** | <ul><li>`seo:validate`: 219/219 URLs, **0 errors**.</li><li>Every page has a unique title, a description, a self-referencing canonical, OG and Twitter tags, and valid JSON-LD (Organization, LocalBusiness, Product, Article, Breadcrumb, FAQ and more).</li><li>CMS overrides for canonical, OG, robots and schema are honoured (unit-tested).</li><li>Rendering without JavaScript is verified.</li></ul>105 editorial warnings: long titles and descriptions, and thin gallery text. |
| 6 | Existing URLs are preserved or redirected | ✅ **Pass for every known URL** · ⏳ **GSC confirmation pending** | <ul><li>All 321 audited URLs PASS: 152 kept, 161 single-hop 301, 1 x 410, 0 chains, loops or homepage dumps (`docs/seo/url-map.csv`; e2e re-checks every row).</li><li>The Google Search Console and backlink exports have **not been supplied**. URLs that only GSC knows about cannot be ruled out until they are.</li></ul> |
| 7 | Enquiries are stored correctly | ✅ **Pass** | Estimate, contact and careers submissions are stored with a reference, customer link, source and UTM, sanitised, rate-limited and spam-checked. Office notification and autoresponder emails are sent (SMTP tested). Admin workflow e2e passes. |
| 8 | Payment integration is verified | ❌ **Not complete: blocked on the client** | <ul><li>The integration layer is complete and verified end to end with the built-in **sandbox** gateway: server-side sessions, signed webhooks, replay and amount checks, verification, refunds and payment links (30 API tests, 5 e2e).</li><li>The **client's real payment provider has not been identified.** The information request is in `docs/PAYMENT-INFO-REQUEST.md`.</li><li>Until the provider is implemented and tested in its own test mode, "Pay Online" keeps using the **existing WordPress payment page** (`payments.mode=legacy`) and online orders are "request to book" with no card payment. Production runs with `PAYMENT_PROVIDER=none`.</li></ul> |
| 9 | Admin permissions work | ✅ **Pass** | <ul><li>A test generated from the route registry checks that every protected endpoint returns **401 without a token and 403 without the permission**.</li><li>Role matrix tests; Super Admin protections; escalation and IDOR tests (`owasp.test.js`); content managers' drafts-only rule.</li></ul> |
| 10 | Mobile and desktop layouts pass testing | ✅ **Pass on Chromium** · ⚠️ Firefox and WebKit not yet run | <ul><li>7 widths (320 to 1920 px) × 8 templates: no overflow, the right navigation, readable text, 24 px tap targets.</li><li>axe-core WCAG 2.2 AA: 0 serious or critical issues on 12 templates.</li><li>A real **1280 px overflow bug** and **4 px tap targets** were found and fixed (§4).</li><li>Firefox and WebKit are not installed in this build environment. CI is configured to run the full suite in all three engines (`E2E_BROWSERS=chromium,firefox,webkit`), but CI has not run yet because there is no remote repository.</li></ul> |

---

## 2. Test inventory and results (final run, Phase 8)

| Suite | Tool | Tests | Result |
|---|---|---|---|
| API integration: auth, content, operations, public, payments, security, rate limits, **OWASP**, **SEO and redirects**, **email (real SMTP session)**, **password policy**, **frontend↔API contract**, **data integrity**, **per-user rate limits** | `node:test` + Supertest + mongodb-memory-server | 198 | **198 pass** |
| Website components: Pagination, Price, Breadcrumbs, Img, quantity stepper, add to basket (online/quote/unavailable), contact form validation and server errors, multi-step estimate form with conditional fields | **Vitest** + Testing Library + jsdom | 26 (incl. SEO, title/description length and catalogue-parameter unit tests) | **26 pass** |
| Shared: pricing and VAT, redirect patterns, monitoring scrubber | `node:test` | 12 | **12 pass** |
| End-to-end: site crawl, links, legacy URLs, journeys, forms, ordering, payments, admin CMS, SEO rendering, URL map, security headers and CSP, client navigation, responsive matrix, accessibility, **full admin + site sweep**, **integration requirements** | **Playwright** + axe-core | 73 | **69 pass, 4 skipped** (Firefox and WebKit not installed here), 0 fail |
| SEO validator (raw HTML, no JS) | `npm run seo:validate` | 219 URLs | 0 errors, 16 editorial warnings |
| URL migration map | `npm run seo:map` | 321 URLs | 321 PASS, 0 blocking |
| Dependency audit | `npm audit` | — | 0 vulnerabilities |

**Coverage by the brief's list:**
- **Frontend:**
  - components (Vitest);
  - pages (SSR crawl and per-template assertions);
  - responsive (7-width matrix plus iPhone 13);
  - form validation (component and e2e);
  - navigation (mega menu, mobile drawer, client router);
  - browser compatibility (Chromium here; the three-engine CI job is ready).
- **Backend:** API, authentication, authorisation, database (real MongoDB in memory with the real migrated data), uploads, payments and webhooks.
- **End-to-end:** visitor browsing, enquiry submission, admin login, CMS editing, image upload, page publishing, product management, online ordering, payment (sandbox) and SEO rendering.

## 3. Security audit summary
See **[SECURITY.md](SECURITY.md)**. Eleven findings were fixed:
- access tokens survived session revocation;
- `unsafe-inline` scripts were allowed; there is now a CSP nonce;
- secrets and payment tokens appeared in logs;
- public reads had no rate limit;
- the password policy was weak;
- a critical and a high dependency advisory;
- the same-origin admin was blocked by CORS;
- dotfile paths were redirected instead of refused;
- there was no email transport, so password resets could not be delivered;
- one non-constant-time secret comparison;
- an env-file comment trap.

An automated test exists for each. Every OWASP Top 10 area has controls with test evidence. The go-live security checklist is in SECURITY.md §3.

## 4. Defects found and fixed during QA

| Defect | Impact | Fix |
|---|---|---|
| **Client-side navigation to any CMS page showed "We can't find that page"**. The loader received `/about-us/_.data` instead of `/about-us/`. | **Critical**: every in-site link to About, Contact, the service pages and so on rendered a 404 after the first page view. Previous tests checked only the URL. | `pagePath()` strips the data suffix. A new e2e compares client-rendered and server-rendered H1s for 11 route types (still run against the Next.js build). |
| Horizontal scroll at 1280–1320 px on every page | Header CTA pushed off-screen on common laptops | Tightened the header spacing at the `xl` breakpoint only |
| Hero slideshow dots were 4 px tall | WCAG 2.5.8 target size | 24 px hit area, same look |
| The 404-monitor list ignored "show ignored = false" | Ignored entries reappeared | The controller uses the validated query |
| `PAYMENT_WEBHOOK_SECRET`, `SENTRY_DSN` and `BASIC_AUTH` would have taken comment text as their values in production env files | The site would have been behind a password | Templates rewritten; `compose config` checked |
| `http://` apex needed two redirects | SEO: chain | One 301 for every host variant |
| The website CSP had no YouTube or Vimeo `frame-src` | Video sections would have been blocked in production | Added |
| Plus the 11 security findings in SECURITY.md | | |

## 5. Deployment rehearsal (staging rehearsal in Docker)

| Step | Result |
|---|---|
| Build the `aioeh` image (Next.js standalone, multi-stage, non-root, read-only filesystem, health check) | ✅ 430 MB uncompressed |
| Compose up: Caddy (TLS), app, MongoDB with auth and a least-privilege app user, backup | ✅ all healthy |
| Seed (inside the image) with the least-privilege user; integrity check; copy the media volume | ✅ |
| HTTPS, HSTS and CSP nonce; staging `X-Robots-Tag: noindex`; legacy redirects; the admin at `/admin` with `X-Frame-Options: DENY` and noindex | ✅ |
| `http://apex`, `https://apex` and `http://www` → `https://www` | ✅ a single 301 each |
| Nightly backup (database plus media to an rclone remote) | ✅ 160 KB archive plus media |
| **Restore drill**: drop products (site 404) → restore → site 200 | ✅ 1,294 documents restored |
| `deploy.sh test` → `deploy.sh test2` (each with a pre-deploy backup) | ✅ |
| `deploy.sh broken` (an image that crashes) | ✅ **automatic rollback** to `test2`; exit 1 |
| `deploy.sh rollback` | ✅ back to `test` |

Not rehearsed: real Let's Encrypt issuance (it needs public DNS), GitHub Actions (no remote repository yet), and an off-site bucket (a local rclone remote was used).

## 6. Performance

**Optimisations in place:**
- **Images:**
  - WebP masters (max 2,400 px), on-the-fly resizing with a 30-day cache, `srcset`/`sizes`, lazy loading below the fold;
  - the LCP image is preloaded with `fetchpriority=high`;
  - dimensions are set (CLS ≈ 0), and blur placeholders are used.
- **JavaScript:** route-level code splitting and immutable hashed assets.
- **Offscreen sections:** `content-visibility: auto` (added in this phase: homepage style and layout work down 27%, TBT 840 → 590 ms on a 4× throttled CPU).
- **Caching:** HTML is rendered per request (`private, no-store`, fresh CSP nonce); hashed assets are immutable; API responses are cached in memory for 60 s and invalidated on publish.
- **Database:** indexes verified with the profiler (no unindexed queries on any page); compression at every layer.

**Lighthouse 12.8 (mobile profile, local, single run; raw reports in `docs/qa/lighthouse/`):**

| Page | Perf (sim / devtools) | LCP (sim / devtools) | TBT (devtools) | CLS | A11y / BP / SEO |
|---|---|---|---|---|---|
| Home | 78 / 82 | 4.2 s / 2.0 s | 590 ms | 0.001 | 97–100 / 100 / 100 |
| Wedding marquees | 85 / 89 | 3.4 s / 2.1 s | 350 ms | 0.001 | 96 / 100 / 100 |
| Glassware category | 89 / 85 | 3.2 s / 4.2 s | 80 ms | 0.031 | 100 / 100 / 100 |
| Product | 92 / 95 | 2.8 s / 2.3 s | 30 ms | 0.001 | 100 / 100 / 100 |
| News | 87 / 86 | 3.4 s / 4.0 s | 110 ms | 0.001 | 100 / 100 / 100 |

**Load test** (Next.js build; autocannon 8, 20 concurrent connections, 15 s, one process, 4 vCPUs, no CDN; raw output in `qa/evidence/09-load-test.txt`):

| Endpoint | Throughput | Latency |
|---|---|---|
| Homepage | 44 req/s | p50 435 ms, p99 595 ms |
| Product page | 76 req/s | p50 251 ms, p99 412 ms |
| Catalogue API (24 products) | 220 req/s | p50 88 ms, p99 143 ms |

There were 0 errors. The rate limiter answered 429 once a single client went over 600 API reads a minute, as designed.

The Lighthouse figures above were measured on the previous build. The page markup, images and CSS are unchanged; the JavaScript runtime is now Next.js. Re-run Lighthouse on staging before launch.

**Honest assessment:**
- CLS, best practices and SEO are excellent.
- Product pages meet the LCP target (≤ 2.5 s).
- The homepage and service pages meet it only with devtools throttling.
- These are lab numbers from a shared build container on localhost, so they are noisy (the category and news LCPs swing between methods). **They are not yet "excellent mobile performance" on every template.**
- Remaining levers, in order of value:
  1. a CDN in front of `www` (Cloudflare), which will remove most of the simulated-network LCP;
  2. measuring on staging with PageSpeed Insights and real-device field data (CrUX) after launch;
  3. reducing the homepage hydration cost (TBT) by lazy-hydrating the carousel and lightbox and trimming axios (21 KB gzipped) in favour of `fetch`;
  4. editorial: smaller hero photographs.
- The Lighthouse accessibility score of **96–97** on two pages is a tooling artefact of `content-visibility`: the tool can't sample colours or overlaps in sections the browser hasn't rendered yet. The flagged text measures **5.5:1** contrast when rendered, and axe with all sections rendered reports 0 issues. This is noted so the score isn't mistaken for a real barrier.

## 7. Outstanding issues and go-live prerequisites (honest list)

**Blocking acceptance (needs the client):**
1. **Payment provider unknown.** The real integration cannot be built or verified until the client answers `docs/PAYMENT-INFO-REQUEST.md`. Until then the existing WordPress payment page stays in use, which keeps a dependency on the WordPress host.
2. **Privacy policy content.** The page currently says "content required from the client". A GDPR-compliant policy must be supplied before launch, because the site collects personal data. Opening hours also need confirming.
3. **Google Search Console, analytics and backlink exports**, to confirm that no URL receiving traffic is missing from the redirect map.

**Go-live prerequisites (operations; the code is ready):**

4. **The code is not in version control.** Nothing has been committed and there is no remote repository. A GitHub repository is needed for CI/CD (the workflows are written but have never run), for image publishing and for rollback history. **The first CI run is also the first Firefox and WebKit run.**
5. Credentials and accounts:
   - SMTP: the transport is tested against a local SMTP server, not a real provider;
   - MongoDB Atlas;
   - backup bucket;
   - Turnstile;
   - optional Cloudinary and Sentry.
6. Servers and DNS: staging and production VMs, DNS records, real certificates. Then run the SEO launch checklist (`docs/seo/SEO-MIGRATION-REPORT.md` §6) and repeat Lighthouse on staging.
7. Client acceptance testing on staging. **The WordPress site must stay live until this is passed.**

**Known limitations (accepted, documented):**

8. Single-server Compose stack: no automatic failover. Rate limits, the API cache and the 404/redirect-hit batches are held in the one app process.
9. Error monitoring is server-side only. Browser JavaScript errors are not collected.
10. Cloudinary is implemented but unverified (see criterion 4).
11. Content items from the migration need editorial attention:
    - 36 long titles and 61 descriptions outside the recommended length;
    - thin gallery text;
    - 2019 job adverts (JobPosting schema withheld);
    - verbatim product copy;
    - one possibly unlicensed stock image (README).
12. Customer accounts (`/my-account/`) are out of scope; the old URLs redirect to the basket.
