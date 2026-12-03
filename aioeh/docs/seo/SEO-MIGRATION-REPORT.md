# SEO migration report: marqueehire.ie (WordPress) → new platform

**Goal:** keep existing Google rankings, indexed URLs, backlinks and organic traffic through the move.
**Deliverables:**
- [`url-map.csv`](url-map.csv): the URL mapping file, one row per known old URL;
- this report;
- the tools that produced both. They can be re-run at any time and must be re-run against staging before launch.

| File | What it is |
|---|---|
| `docs/seo/audit/` | Crawl of the live WordPress site: `audit.json`, plus `pages.csv`, `links.csv`, `images.csv` and `redirects.csv` for spreadsheets, and `summary.json` |
| `docs/seo/url-map.csv` | Old-to-new mapping with validation results against the new site |
| `docs/seo/url-map-issues.json`, `url-map-summary.json` | Validation detail and summary |
| `docs/seo/validation.json` | New site's SEO output check (`npm run seo:validate`) |
| `tooling/seo/crawl.mjs` | Crawler (`npm run seo:crawl`) |
| `tooling/seo/build-map.mjs` | Mapping and redirect validator (`npm run seo:map`); exits 1 on any blocking problem |
| `tooling/seo/validate.mjs` | Validator for the new site's head tags, schema and SSR (`npm run seo:validate`); exits 1 on errors |

---

## 1. Audit of the existing site (crawled 25 Nov 2026)

### Sources used
The brief said not to assume the accessible sitemap is the full index, so the crawl combined six sources:
1. `robots.txt` sitemap lines;
2. the WordPress core sitemap `/wp-sitemap.xml`, an index of 9 sub-sitemaps (289 URLs);
3. the legacy static `/sitemap.xml`. This is a 2011 file listing old-site URLs; every one of them was checked;
4. link discovery from every crawled page;
5. the Phase 1 URL inventory (`docs/plan/url-inventory-and-redirect-map.csv`);
6. probes of WordPress-generated URLs that never appear in sitemaps: pagination, author, date, feed, `?page_id=`, `/home/`, `/index.php`, the cart and account pages.

**Not available:** Google Search Console and analytics exports. They were not supplied, and the site is the client's property, so they must be requested (see the checklist below). `build-map.mjs --gsc <export.csv> --backlinks <export.csv>` merges them in and raises the priority of any URL with clicks, impressions or backlinks. **Any URL found only in GSC must be added to the map before launch.**

### Results
| Metric | Value |
|---|---|
| URLs checked | 329 (301 live HTML pages) |
| In sitemaps | 289 |
| Live but **not** in any sitemap | 30 (pagination, author and date archives, `/gallery/`, `/testimonial/`, account pages) |
| Status codes | 200: 303 · 301: 10 · 302: 1 · 403: 2 · 404: 13 |
| Redirect chains / loops | none |
| Pages with a meta description | **0 of 301**. WordPress output none, so Google wrote its own snippets |
| Pages missing a canonical | 54 |
| H1 problems | 10 pages without an H1, 26 with several |
| Images without alt | 658 of 4,287 |
| Duplicate titles | e.g. `/product-hire/` = `/product-category/product-hire/`, `/long-term-hire/` = `/gallery/long-term-hire/`, duplicate testimonials |
| Structured data | Product only (WooCommerce) |
| Broken internal links | 4: `/marquee-hire/special-offerspackages/`, and `info@…` email addresses written as relative links on 3 job pages |

**Page types:**

| Type | Count |
|---|---|
| Product | 124 |
| Blog post | 47 |
| Testimonial (thin single pages) | 39 |
| Page | 31 |
| Product category | 15 |
| Gallery | 7 |
| Author archive | 6 |
| Blog category | 5 |
| Blog index (paginated) | 4 |
| Testimonial archive | 4 |
| Shop archive | 4 |
| Shop utility | 3 |
| Plus | a WordPress login page, search results, tags, a date archive and an internal "banner" post leaked into the sitemap |

**Existing WordPress redirects, all preserved (each now resolves in a single 301):**
- `/contact/` → `/contact-us/`
- `/about/` → `/about-us/`
- `/testimonials/` → `/company/testimonials/`
- `/index.php` and `/home/` → `/`
- `/product/` → `/product-hire/`
- `?page_id=2` → `/equipment-hire/`
- `?page_id=432` → `/marquee-hire/wedding-packages/`
- `/marquee-hire/wedding-marquees/` → gallery
- `/title-to-go-here/` → `/equipment-hire-for-all-events/`
- `/checkout/` → `/cart/` (302)

### URL patterns on the old site
| Pattern | Example | Treatment |
|---|---|---|
| `/marquee-hire/<service>/` | `/marquee-hire/weddings/` | **Kept** |
| `/<page>/` | `/about-us/`, `/contact-us/`, `/receive-an-estimate/` | **Kept** (a few legacy pages are 301'd to their replacement) |
| `/product/<slug>/` | `/product/cake-slice/` | **Kept** (123 of 124; the duplicate `/product/linen/` is 301'd to the category) |
| `/product-category/product-hire/<cat>/` | | 301 → `/product-hire/<cat>/` |
| `/shop/`, `/shop/page/N/`, `/cart/`, `/checkout/` | | 301 → `/product-hire/(?page=N)`, `/basket/` |
| `/<post-slug>/` (blog posts at root) | | 301 → `/news/<slug>/` (approved in Phase 1 so `/news/` is a real section) |
| `/category/<cat>/`, `/tag/<tag>/`, `/author/<x>/`, `/YYYY/(MM/)` | | 301 → `/news/`. These are thin duplicates; their posts are all redirected individually |
| `/testimonial/<name>/` | | 301 → `/testimonials/`. Thin single-quote pages consolidated into one strong page |
| `…/page/N/` | `/news/page/3/` | 301 → listing `?page=N` in one hop (generic rule, `src/shared/redirects.js`) |
| `/wp-content/uploads/…` | images linked from other sites | 301 → migrated media file (by original filename, size suffixes stripped); 410 if the image wasn't migrated |
| `/test-page/` | WordPress junk page | **410 Gone** (accepted decision) |
| `/wp-login.php`, `/?s=` | system URLs | not migrated (404) |

### Important landing pages (P1, all kept or 301'd to their exact replacement)
These were ranked as P1 by page type, inbound internal links and their role in the funnel. Re-rank them with GSC data when it arrives.

| URL | Outcome |
|---|---|
| `/` | Kept |
| `/marquee-hire/` | Kept |
| `/marquee-hire/weddings/` | Kept |
| `/marquee-hire/event-marquees/` | Kept |
| `/marquee-hire/party-marquees/` | Kept |
| `/marquee-hire/festivals/` | Kept |
| `/marquee-hire/planning-service/` | Kept |
| `/marquee-hire/wedding-packages/` | Kept |
| `/product-hire/` | Kept |
| `/receive-an-estimate/` | Kept |
| `/about-us/` | Kept |
| `/contact-us/` | Kept |
| `/long-term-hire/` | → `/marquee-hire/long-term-hire/` |
| `/contact-us/join-the-team/` | → `/careers/` |
| `/online-payments/` | → `/pay-online/` |
| `/online-payments/thank-you/` | → `/pay-online/confirmation/` |

---

## 2. URL mapping: [`url-map.csv`](url-map.csv)

The file has one row per known old URL. It covers all 321 known URLs: sitemap URLs, discovered URLs, probes and Phase 1 inventory rows; duplicates are merged. Columns:
- **Requested columns:** `existing_url`, `new_url`, `page_type`, `migration_action`, `redirect_requirement`, `seo_priority`.
- **Evidence:**
  - old status, title, canonical and H1;
  - new title and canonical;
  - whether the URL was in the old sitemap;
  - internal inlinks, GSC clicks and impressions, backlinks;
  - notes;
  - `validation_findings` and `validation` (PASS/REVIEW/FAIL).

Every row is produced by **requesting the old path on the new site** and following redirects, so the file reflects real behaviour rather than intent.

| Migration action | URLs |
|---|---|
| Keep URL (served 200 at the same address) | 152 |
| 301 redirect (single hop to a 200 page) | 161 |
| 410 Gone (`/test-page/`) | 1 |
| Not migrated: system URLs (`wp-login.php`, `?s=`) | 4 |
| 404: **not live on the old site either** (the 3 broken `info@` links on job pages) | 3 |

**Priority:**

| Priority | URLs |
|---|---|
| P1 critical | 19 |
| P2 high | 67 |
| P3 medium | 159 |
| P4 low | 72 |

**Validation: 321 PASS · 0 REVIEW · 0 FAIL · 0 blocking.** Each run checks for:
- redirect chains (>1 hop) and loops;
- non-301 redirects;
- targets that are not 200;
- a non-homepage URL redirected to the homepage;
- a page that was live on WordPress and is now 404;
- a page now marked 410;
- a canonical pointing elsewhere;
- a missing title;
- a page that was indexable and is now noindex;
- a destination that differs from the Phase 1 plan.

**Rules applied:**
- URLs are preserved wherever the page still exists (all service pages and 123 products).
- Every change is a permanent **301** in **one hop**. The Next.js proxy (`src/proxy.js`) resolves exact rules, prefix rules and WordPress patterns before any rendering, and the redirect manager flattens chains (see §5).
- **No blanket redirects to the homepage.** Only `/home/`, `/index.php` and WordPress "home" pagination go to `/`; everything else goes to its closest equivalent.
- Duplicates removed: product-category vs `/product-hire/`, `/long-term-hire/` vs gallery, duplicate testimonials, and the `/product/linen/` vs category clash.
- Broken internal links fixed: the `special-offerspackages` link is 301'd, and email addresses are rendered as `mailto:`.

**Accepted decisions** (recorded in `build-map.mjs` and not flagged):
- `/test-page/` → 410;
- `/my-account/*` → `/basket/`. Customer accounts are out of scope; the Phase 1 plan had `/account/`.

---

## 3. SEO architecture (new site)

| Requirement | Implementation |
|---|---|
| Dynamic titles | `seo()` (`src/web/lib/next-seo.js`) is used by every route's `generateMetadata`. It takes the CMS SEO title, or a computed title, applies the site-wide title template, and adds "— Page N" on paginated listings. All 219 sitemap URLs have **unique** titles. |
| Dynamic meta descriptions | From the CMS, or computed per type (product price and highlights, category counts, post excerpt). **Every page has one; the old site had 0.** |
| Canonical URLs | Absolute and self-referencing. Paginated listings self-canonicalise (`/news/?page=3`). Filtered and sorted catalogue views are `noindex, follow`. The CMS canonical override wins. |
| Open Graph / Twitter | `og:title/description/url/type/locale/site_name/image/image:alt`, `twitter:card/title/description/image/image:alt` and `twitter:site` (if a handle is set). CMS OG title, description and image override. |
| XML sitemap | `/sitemap.xml` is generated from the database (cached for 10 minutes and refreshed on publish). It includes images and leaves out noindex, draft and system pages. |
| Robots.txt | `/robots.txt` is generated from the SEO settings. It disallows basket, checkout, order, payment confirmation, search, `/api/` and preview, and has a Sitemap line. Non-production environments must send `noindex` (see `docs/DEPLOYMENT.md`). |
| Breadcrumb schema | `BreadcrumbList` on every page with breadcrumbs |
| Organisation schema | `Organization` (`/#organization`) on the homepage |
| LocalBusiness schema | `LocalBusiness` (`/#business`) on the homepage: address, geo, phone, opening area, sameAs. Products, articles and services reference it as publisher or provider. |
| Product schema | `Product` with `Offer` (EUR price ex VAT, `UnitPriceSpecification`, availability mapped from stock status). Quote-only items have no price. |
| Article schema | `Article` on news posts and case studies (headline, dates, image, publisher) |
| Other | `WebSite` + `SearchAction`, `FAQPage` (FAQ sections), `Service` (service landing pages), `CollectionPage`, `ImageGallery`. Any item can switch type or add extra JSON-LD in the CMS. |
| Image alt text | Alt is required on media in the library. `<img>` always renders an `alt` (empty for decorative images). **Validator: 0 images without alt** on all 219 URLs; the old site had 658. |
| Pagination SEO | Unique title and canonical per page. Old `/page/N/` URLs are 301'd to `?page=N`. Page 1 is never duplicated (`?page=1` → canonical `/news/`). |
| Index/noindex controls | Per item (noindex, nofollow) in every SEO panel, and per environment (staging sends `X-Robots-Tag: noindex`, see the deployment guide). Noindex items are automatically removed from the sitemap and site search. |

---

## 4. Rendering

Every public page is **server-side rendered** (Next.js App Router server components). The full HTML is in the initial response: content, links, head tags and JSON-LD. JavaScript only adds interactivity: basket, filters, galleries and forms. This is checked automatically:
- `npm run seo:validate` fetches every sitemap URL **without executing JavaScript**. It requires a `<title>`, description, canonical, one H1, OG/Twitter tags, valid JSON-LD and alt on every image, and counts the server-rendered words. **Result: 219/219 pages, 0 errors, average 302 words of SSR text per page.**
- The e2e test `tests/e2e/seo.test.mjs` does the same for key templates and also loads them with JavaScript disabled in a real browser.

The 105 warnings in `validation.json` are editorial, not technical:
- 36 titles over 70 characters;
- 61 descriptions outside 50–170 characters;
- 8 gallery pages with fewer than 60 words of text, which is expected for photo galleries; adding an intro paragraph in the CMS would help.

---

## 5. Admin SEO dashboard (CMS → SEO)

| Content managers can edit | Where |
|---|---|
| SEO title, meta description (with Google preview and length guidance) | Every page, product, category, post, gallery, case study, job and service: **SEO** panel |
| Canonical URL | SEO panel → Canonical URL override |
| Focus keyword | SEO panel |
| Open Graph image, title and description | SEO panel (falls back to the item image, then the site default) |
| Robots directives | SEO panel → noindex and nofollow. Site-wide robots.txt additions are under SEO → Site-wide settings. |
| Schema settings | SEO panel → schema type (or "none") and extra JSON-LD, validated on save. Organisation details are in SEO → Site-wide settings. |
| Redirects | **SEO → Manage redirects** (301/302/410, exact or prefix, hit counts), **Import / export redirects** (CSV with a dry-run check) and **404 monitor** |

**Redirect safeguards** (`src/server/services/redirects.js`, tested in `tests/api/seo.test.js`):
- If a destination is itself redirected, it is **flattened** to the final URL. When a URL that other rules point at gets its own redirect, those rules are re-pointed, so every redirect stays one hop.
- **Loops are refused**, including prefix rules that point inside themselves. A **catch-all `/` prefix rule is refused**, because it would send every missing URL to one page.
- A 410 page cannot be used as a destination. Full URLs on this site are stored as paths.
- Changing a live page's URL creates the 301 automatically when it is published.

**404 monitor:** the application counts every page request that ends in a 404 and writes the batch to the database each minute, with hits, bot hits and referrers. Scanner noise (`wp-login`, `.php` and so on) is ignored, and entries expire after 180 days. Editors fix a URL with a 301, mark it 410, or ignore it. Redirect hit counts come from the same report.

**Page check:** SEO → Page check flags missing or long titles and descriptions and missing H1 sections on every page.

---

## 6. Migration checklist

> **Do not remove, overwrite or decommission the WordPress site until the new platform has passed acceptance testing (`docs/QA-REPORT.md`) and the post-launch checks below have been green for at least 4 weeks.** Keep the WordPress files and database for at least 12 months after that.

### Pre-launch
- [ ] **Full WordPress backup**: database dump plus `wp-content`. Store it off-server and test-restore it to a private host. *(Client or current host: Graphedia.)*
- [x] **URL inventory exported**: `docs/seo/audit/` and `docs/seo/url-map.csv`.
- [ ] **Google Search Console baseline**: export 16 months of Performance data (Pages and Queries tabs: clicks, impressions, CTR, position), the Indexing → Pages report, Links → Top linked pages (external), and Sitemaps. *(Needs client access.)* Then run `npm run seo:map -- --gsc gsc-pages.csv --backlinks links.csv` and map every new URL it reports.
- [ ] **Analytics baseline**: GA4 (or Universal Analytics archive) organic landing pages, sessions and conversions (estimate form, calls) for the last 12 months. Note seasonality, since wedding enquiries peak in Jan–Mar.
- [ ] **Backlink export** (GSC Links, plus Ahrefs or Semrush if available). Confirm that every linked URL is mapped.
- [ ] Rank snapshot for the key terms (marquee hire Wexford/Ireland, wedding marquee hire, party hire Wexford and so on).
- [ ] Staging runs with `SITE_URL` = staging domain, `X-Robots-Tag: noindex` and HTTP auth. **Never let staging be indexed.**
- [x] **Redirect validation**: `npm run seo:map -- --new https://staging…` reports 0 blocking (321/321 PASS locally).
- [x] **Sitemap validation**: every sitemap URL returns 200, self-canonical, indexable, single host, no duplicates (`seo:validate`).
- [x] **Robots.txt validation**: no `Disallow: /`, Sitemap line present, system paths disallowed.
- [x] **Canonical validation**: absolute, self-referencing, page-specific on pagination.
- [x] **Broken link testing**: internal links crawled by the e2e suite (`site.test.mjs`); the 4 broken WordPress links are fixed.
- [x] **Structured data validation**: JSON-LD parses on 219/219 URLs. Also spot-check the homepage, a product, a post and a FAQ page in Google's Rich Results Test on staging, which needs a public staging URL.
- [ ] **Mobile performance / Core Web Vitals**: run Lighthouse or PageSpeed Insights on staging for the homepage, a service page, a category, a product and a post. Target LCP < 2.5 s, INP < 200 ms, CLS < 0.1 (see `docs/QA-REPORT.md` §Performance).
- [ ] Re-run `npm run seo:crawl` on the day before launch to catch content added to WordPress since 25 Nov 2026.
- [ ] Lower DNS TTL to 300 s 48 h before the switch.

### Launch day
- [ ] Switch DNS. Confirm `http://`, apex `marqueehire.ie` and `www` all 301 to `https://www.marqueehire.ie/` in **one hop**.
- [ ] Run `npm run seo:map -- --new https://www.marqueehire.ie` and `npm run seo:validate -- --base https://www.marqueehire.ie` against production. Both must exit 0.
- [ ] Confirm production sends **no** `noindex` (meta or header) and `robots.txt` is the production one.
- [ ] GSC: verify the property (the DNS TXT record survives the move), submit `https://www.marqueehire.ie/sitemap.xml`, and remove the old `wp-sitemap.xml`. Inspect and request indexing for the P1 URLs.
- [ ] Analytics and Tag Manager IDs set in Settings → Tracking. Confirm events fire (estimate form submit, `tel:` clicks, payment).

### Post-launch monitoring (daily for 2 weeks, then weekly for 3 months)
- [ ] **GSC → Pages**: watch "Not found (404)", "Page with redirect", "Duplicate without user-selected canonical" and "Crawled – currently not indexed".
- [ ] **CMS → SEO → 404 monitor**: redirect anything with real hits or referrers.
- [ ] **GSC → Performance**: compare clicks and impressions per landing page against the baseline. A dip for 2–4 weeks is normal; investigate any P1 or P2 page still down more than 20% after 4 weeks.
- [ ] **GSC → Core Web Vitals and Enhancements** (Breadcrumbs, Products, FAQ): no new errors.
- [ ] Re-run `seo:validate` after major content changes.
- [ ] After 4 clean weeks: archive WordPress (read-only backup); do not delete it. Keep redirects **permanently**, for at least a year and ideally forever.

## 7. Open items
- **GSC, analytics and backlink exports** are needed to confirm that no URL that receives traffic or links is missing from the map. The client needs to grant access.
- Editorial warnings: shorten 36 long titles and adjust 61 descriptions in the CMS, and add intro text to gallery pages.
- The 3 `/…/info@allinoneeventhire.ie` URLs were broken on the old site too; they stay 404 on purpose.
