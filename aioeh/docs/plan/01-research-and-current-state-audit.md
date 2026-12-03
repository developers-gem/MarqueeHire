# 01 — Research & Current-State Audit

**Project:** All in One Event Hire: website rebuild (marqueehire.ie)
**Research date:** 25 Nov 2026
**Status:** Discovery. No code written.

Companion files:
- `url-inventory-and-redirect-map.csv`: all 272 live sitemap URLs plus legacy and new URLs (288 rows), with title, H1, meta, canonical, word count, images, proposed new URL and action
- `fews-reference-url-inventory.csv`: 81 Fews Marquees URLs, discovered from navigation and links (see limitations)

---

## 1. Research method and limitations

| Source | Method | Result |
|---|---|---|
| `marqueehire.ie/sitemap.xml` (as briefed) | Direct fetch | ✅ Fetched. **It is a stale static file dated 2011-08-12** with 17 URLs, several dead or placeholder (e.g. `/title-to-go-here/`, `/?page_id=432`). It is *not* the live sitemap. |
| `marqueehire.ie/robots.txt` | Direct fetch | ✅ Points to `wp-sitemap.xml` (WordPress core sitemap) and shows WooCommerce rules |
| `marqueehire.ie/wp-sitemap.xml` + 10 child sitemaps | Crawled | ✅ **272 URLs**, all returning HTTP 200 |
| All 272 URLs | Crawled at 0.35 s intervals | ✅ Status, redirects, title, meta description, canonical, robots, H1, word count, image count, schema types |
| WP REST API (`/wp-json/wp/v2/*`) | Public endpoints | ✅ Page hierarchy, templates, created and modified dates, post dates, media count (774). Custom post types are not exposed over REST. |
| WooCommerce Store API (`/wp-json/wc/store/v1/*`) | Public endpoints | ✅ All 124 products: prices, categories, purchasability, type, images |
| Checkout flow | Added one package to an anonymous session basket, loaded `/checkout/` | ✅ Gateways inspected. **No order was placed and no payment was attempted.** |
| "Pay Online" flow | Form markup and JS inspected | ⚠️ The gateway hand-off happens server-side after submission. **I did not submit the form, because that would start a real payment session against the client's merchant account.** The gateway is therefore **unconfirmed** (see §6). |
| `fewsmarquees.co.uk/page-sitemap.xml`, `post-sitemap.xml`, `sitemap_index.xml`, `robots.txt`, REST API, theme CSS | Direct fetch, retried with spacing; also tried via a separate fetch service | ❌ **Every uncached request returned HTTP 429 Too Many Requests** (origin rate limiting on WP Cloud). The separate fetch service could not resolve the host. **Neither Fews sitemap could be read.** |
| Fews homepage | CDN-cached fetch plus headless Chromium render | ✅ Full HTML, mega-menu, section structure, computed typography and colours, font files, full-page screenshot |
| Fews URL inventory | Extracted from homepage navigation, body and footer links | ✅ 81 unique internal URLs. **This is a partial inventory**: post and case-study URLs not linked from the homepage are missing. No URLs were invented. |

> **Action to complete the Fews inventory:** fetch the two Fews sitemaps from an ordinary browser or residential connection (they are public) and append them to `fews-reference-url-inventory.csv`. This is a reference site only, so the gap does not block architecture work.

---

## 2. Current platform: marqueehire.ie

| Aspect | Finding |
|---|---|
| CMS | WordPress (REST API live), custom theme `marquee` (Bootstrap 3, jQuery, Slick carousel, lightGallery) |
| Agency | Graphedia (credited in the footer; also author of the custom payment plugin) |
| Commerce | WooCommerce (REST v1–v3, Store API, POS catalogue namespace present) |
| Forms | Gravity Forms + Gravity Forms Zero Spam + Simple Cloudflare Turnstile |
| Payments | Custom plugin `wp-payments-quickpay-multiform` (Graphedia) and WooCommerce (**no gateway enabled**) |
| Consent | Complianz GDPR Premium (with Google Consent Mode) |
| Tracking | Google Tag Manager, Meta Pixel via PixelYourSite (incl. Conversions API) |
| Other plugins | WC Fields Factory, TablePress, Jetpack, Wordfence (+ login security), Notibar (announcement bar), Simple History, Regenerate Thumbnails |
| Fonts / brand | Headings **Merriweather** (serif, 500), body **Work Sans** 16px, text `#111111`, brand purple **`#7030A0`** (headings), button purple **`#3B0083`** |
| Hosting | nginx; apex `marqueehire.ie` redirects 301 to `www.marqueehire.ie` (keep this) |

### 2.1 Content volumes

| Type | Count | Notes |
|---|---|---|
| Pages | 37 | Templates: `default`, `page-landing.php` (service landings), `page-full.php` |
| Blog posts | 47 | **Jul 2011 → Feb 2021. Nothing published for almost six years.** Many are under 100 words. |
| Products | 124 | 122 simple, 1 variable ("Linen": attribute *Setting Type*), 1 external ("Lismore Pattern Cutlery") |
| Product categories | 12 | Parent "Product Hire" plus 11 children |
| Testimonials (CPT) | 39 | Each has its own thin URL `/testimonial/{slug}/` |
| Gallery albums (CPT) | 7 | Images lazy-loaded (`data-src`) |
| Banner (CPT) | 1 | `/banner/2429/` ("COVID 19") leaks into the sitemap |
| Payment form (CPT) | 1 | `/payment_form/payment-form/` |
| Media library | 774 items | Uploads date from 2018 to 2024 |

### 2.2 Current navigation (main menu, as rendered)

```
Home
Marquee Hire ▸ Weddings · Corporate Events · Parties · Festivals · Long Term Hire · Planning Service
Product Hire ▸ Crockery · Cutlery · Glassware · Catering Equipment · Chairs · Tables · Linen ·
               Bar & Accessories · Dance Floors & Staging · Misc · Order Online (→ Party Packages)
About Us     ▸ Testimonials · Latest News
Gallery (#)  ▸ Wedding Marquees Inside Set up · Wedding Marquees Outside View · Wedding Ceremony Settings ·
               Corporate · Home Parties · Long Term Hire · Festivals
Contact Us
```
Utility bar: phone `053 9184535` · `info@allinoneeventhire.ie` · **Pay Online** (→ `/payment_form/payment-form/`)
Hero CTAs: "Tap to Call" · "Tap to Receive an Estimate"
Footer menu: Contact Us · About Us · Privacy Policy · Cookie Policy · Marquee Hire (→ `/`) · Product Hire
Footer details: Head office, Whitemill Industrial Estate, Clonard Road, Wexford. "Dublin" and "Wexford" both list the same number, +353 (0)53 9184535.

### 2.3 Page hierarchy (from the REST API)

```
/ (page-landing)                         /about-us/            /company/ (duplicate About)
/marquee-hire/ (page-landing)            /company/testimonials/
  ├ weddings/        (page-landing)      /news/  (blog index; H1 says "Blog")
  ├ event-marquees/  (page-landing)      /contact-us/ (page-full)
  ├ party-marquees/  (page-landing)        └ join-the-team/
  ├ festivals/       (page-landing)      /operations-manager/ /truck-driver/ /site-build-crew/ /lead-foreman/  (jobs, 2019)
  ├ planning-service/(page-landing)      /receive-an-estimate/  (created 21 Sep 2026)
  └ wedding-packages/                    /online-payments/ (says "This page has moved") └ thank-you/
/long-term-hire/ (page-landing)          /shop/ /cart/ /checkout/ /my-account/
/equipment-hire/  /product-hire/         /privacy-policy/ (EMPTY) /cookie-policy/ /terms-conditions/ (82 words)
/covid-19-marquee-hire/  /test-page/ (indexed!)
4 news-style items created as Pages: official-company-opening…, all-in-one-event-hire-and-cobh-150,
  saving-a-wedding-day, new-packages-for-christmas-and-new-year
```

### 2.4 Product catalogue

| Category (slug) | Products |
|---|---|
| Catering Equipment (`kitchen-catering-equipment`) | 30 |
| Linen (`linen`) | 18 |
| Crockery (`crockery`) | 16 |
| Cutlery (`cutlery`) | 13 |
| Glassware (`glassware`) | 12 |
| Tables (`tables`) | 10 |
| Bar & Accessories (`baraccessories`) | 10 |
| Chairs (`chairs`) | 8 |
| Misc (`miscellaneous`) | 8 |
| Dance Floors & Staging (`dance-floors`) | 3 |
| Party Packages (`party-packages`) | 3 (this is the "Order Online" menu item) |

**Pricing model observed**
- Prices are shown **ex-VAT with the inc-VAT figure alongside**, e.g. "€5.50 (€6.77 inc VAT)". VAT is 23%. Prices are per unit; some products carry a "Case Size".
- 118 of 124 products are purchasable ("Add to basket"). Four are priced **€0 / "Read more"**: Kings Pattern Cake Knife, Pallet Bar, Parquet Wooden Dance Floor, White Dance Floor. These behave as price on request.
- Package terms, quoted from the product description: *prices based on collection & return from Clonard, Wexford; delivery by phone booking; 72-hour rental period; subject to availability, with the office confirming stock for the requested date; 48-hour notice required; losses and breakages charged on return.*
- **The checkout does not capture a hire date or a collection/delivery choice.** It only has billing/shipping address and order notes. Availability can't be checked online.
- Probable duplicate: `kings-pattern-starter-fork` and `kings-pattern-starter-fork-2`. There are only 3 multi-image products, and 1 product has no image.

### 2.5 Testimonials, galleries, news
- **Testimonials:** 39 records, shown on `/company/testimonials/` (3,722 words) and in a homepage carousel. They carry name, location, event type, date and quote text. No star ratings.
- **Galleries:** 7 albums totalling hundreds of images (e.g. the Wedding album has 63 `data-src` images). The "Gallery" menu parent links to `#`, so there is no index page.
- **News:** 47 posts plus 4 news-style pages. Notable items: Irish Wedding Awards 2019 finalist and 2020 coverage, "Why Choose a Marquee Wedding?", table size guides. About 20 posts are under 100 words, and 6 are COVID-era.

---

## 3. SEO baseline (marqueehire.ie)

| Check | Result | Impact |
|---|---|---|
| Meta descriptions | **0 of 272 URLs have one** | High: no control over SERP snippets |
| Open Graph image | **0 of 272** | Poor social sharing |
| H1 | **Missing or empty on the homepage and on every service landing page** (weddings, corporate, parties, festivals, planning, long-term hire) | High |
| Canonical | Missing on 18 URLs (all taxonomy archives, `/news/`, `/shop/`) | Medium |
| Duplicate titles | 6 pairs (e.g. Festivals page vs gallery, Long Term Hire page vs gallery, Cart vs Checkout) | Medium |
| Duplicate content | `/company/` ≈ `/about-us/`; `/shop/` ≈ `/product-category/product-hire/` ≈ `/product-hire/` ≈ `/equipment-hire/` | Medium |
| Thin or junk indexable URLs | `/test-page/`, `/banner/2429/`, 39 thin testimonial pages, `/category/uncategorized/`, 2 tag archives, posts with slugs `/576/`, `/712/`, `/2151-2/` | Medium |
| Structured data | Only WooCommerce `Product`/`Offer` and `Organization`. No `LocalBusiness`, `BreadcrumbList`, `Article` or `FAQPage`. | Medium |
| Legal | `/privacy-policy/` is **empty (0 words)** while the site collects personal data and runs Meta Pixel and GTM | **Compliance risk (GDPR)** |
| Sitemap | Legacy static `/sitemap.xml` (2011) still served, alongside `wp-sitemap.xml` | Confuses crawlers |
| Robots meta | `max-image-preview:large` site-wide; noindex only on cart, checkout and account | OK |

> **Missing data:** Google Search Console and GA4 exports, which give each page's clicks, impressions and backlinks, are needed to rank redirect priority. **Client access required** (see Open Questions).

---

## 4. Existing online ordering flow (WooCommerce)

```
Product Hire category ─► Product page ─► "Add to basket" ─► /cart/ ─► /checkout/
                                                                     │
         Billing: first/last name, company, country (IE), address,   │
         town, county (dropdown), Eircode, phone, email;             │
         ship-to-different-address; order notes; coupon; T&Cs tick   │
                                                                     ▼
              "Sorry, it seems that there are no available payment methods."
```
- **Finding: no WooCommerce payment gateway is enabled.** The basket and checkout work, but customers cannot pay, so it's unclear whether an order can be completed at all.
- `/checkout/` redirects to `/cart/` when the basket is empty. That's standard behaviour.
- Totals: subtotal ex VAT + "VAT @ 23%" = total. No shipping rates, because the business is collection-only by default.

## 5. Existing estimate / quote flow

- **Page:** `/receive-an-estimate/`, created 21 Sep 2026, which suggests it is part of a current campaign.
- **Engine:** Gravity Forms form ID 2, posting to itself, protected by Cloudflare Turnstile and a honeypot. **No third-party estimate or quoting service was detected** on the page (no external iframe, script or form action).
- **Fields:**
  1. What type of event are you planning? *(text, required)*
  2. How many people will be attending? *(text, required)*
  3. Do you already have a date? *(Yes/No, required)* → conditional:
  4. How many days is your event? *(text, required)*
  5. When does your event start? *(date, required)*
  6. Full Name · Phone · Email *(required)*
  7. Address *(composite with full country list, required)*
  8. Please describe your event *(textarea, required)*
- The Contact page also has a form and a Google Maps embed, gated by consent.
- **Unknown:** where entries go after submission (email recipients, Gravity Forms entries only, or any CRM). **Client to confirm.**

## 6. Existing online payment flow ("Pay Online")

- **Entry points:** the header's "Pay Online" link goes to `/payment_form/payment-form/`. The old page `/online-payments/` now only says "This page has moved". There is also `/online-payments/thank-you/`.
- **Engine:** Graphedia custom plugin `wp-payments-quickpay-multiform`. The form POSTs to `admin-ajax.php` with `action=payments_form`, `post_id=2475`.
- **Fields:** Amount € (**min €10.00**, 2 dp) · Full Name · Email · **Reference Number, beginning with "AIO"** · Phone · Address · Town · County · Eircode · Message · honeypot `gr_hp_field`. The button reads "Continue to Payment", which implies a redirect to a hosted payment page.
- Front-end JS only does jQuery validation. **The gateway is chosen server-side and was not observed.** The plugin slug contains "quickpay", but that is a naming hint, not evidence of a particular provider.
- **This is effectively a "pay against a quote/invoice reference" flow** for deposits and balances on bespoke marquee bookings. It is separate from the e-commerce basket.

> ❗ **The payment gateway must be confirmed with the client or Graphedia before any payment design is finalised.** See `04-…` §2 and the Open Questions.

---

## 7. Design reference: Fews Marquees (fewsmarquees.co.uk)

### 7.1 Platform (for context only)
WordPress on WP Cloud (Automattic). Custom theme `fewsmarquees` (agency credit "Hint"). UberMenu mega-menu, Rank Math SEO, HubSpot (forms/CRM), Vimeo background-video hero, Smart Post Show Pro (carousels), Logos Showcase, Elfsight testimonials, WebToffee cookie consent.

### 7.2 Typography (computed from the live render)

| Element | Font | Size / line height | Weight | Tracking | Colour |
|---|---|---|---|---|---|
| Body | **Karbon** (self-hosted `Karbon-Web-*.woff2`) | 21 / 25 px | 400 | normal | `#364751` slate |
| Paragraph (intro) | Karbon | 18 / 24 | 400–700 | normal | `#212121` |
| H1 | Karbon | **58 / 63** | 700 | **−2px** | `#E84B0F` orange |
| H2 | Karbon | **52 / 60** | 700 | −1px | `#E75815` orange |
| H3 | Karbon | 30 / 36 | 700 | normal | orange |
| H4 | Karbon | 20 / 26 | 700 | normal | orange |
| Main nav | Karbon | 16 / 21 | 700 | normal, **UPPERCASE** | `#46545E` |
| Primary button | Karbon | 24 | 500 | normal | white on `#EA5911` |

Weights loaded: Regular, Italic, Medium, Medium Italic, Semibold, Bold.
**Karbon is a commercial typeface from Klim Type Foundry.** It needs its own web licence, so we must not take Fews' font files.

### 7.3 Colour and surface system

| Token (Fews) | Value | Use |
|---|---|---|
| Accent | `#E84B0F` / `#EA5911` | Headings, primary CTA, one full-bleed section |
| Slate | `#364751` | Body text, dark full-bleed sections, secondary CTA |
| Slate-2 | `#46545E` | Nav text |
| Light grey | `#E9E9E9` / `#EDEDED` | Alternating section background |
| White | `#FFFFFF` | Default surface and cards |

### 7.4 Layout patterns (homepage, top to bottom)
1. **Sticky white header:** logo left, uppercase nav right, a dark pill "CONTACT" CTA; mega-menu dropdowns
2. **Full-bleed background-video hero** inset with a small margin
3. **Centred intro:** large orange H1 over 2 lines, short paragraph, accent-bulleted feature list, inline orange links
4. **"Marquees for any Event"** on dark slate: centred H2 with a thin rule, a 3 × 2 grid of photo cards with italic captions, "Request a Quote" button
5. **"Award Winning Products"**: a 3 × 3 product card grid on white
6. **Sales-team strip:** headshots, "pick up the phone" message, phone number, CTA
7. **Feature promo banner:** a large image with an overlaid label ("New from Fews: AVANTGARDE")
8. Industrial and Emergency 3-card rows on grey, then on a full-bleed orange section
9. **"The Fews Difference"**: 4 tiles with "Find out more"
10. **"Our Mission"**: 6 white cards on grey, each with an H3 and a bullet list
11. **"Our Process"**: 4 large numbered steps (01–04) split by vertical rules, plus a CTA
12. **Testimonials carousel**, then a **"Success Stories" case-study carousel**
13. **Parallax sustainability banner**, then a **client logo carousel**
14. Team strip repeated, then a **dense slate footer**: logo, company details, social links, award badges, then 5 link columns (About, Products, Sectors, Case Studies, Request a Quote and brochure PDFs)

### 7.5 Information architecture patterns worth adopting
- **Audience-led top nav** (Corporate · Festivals · Weddings · Parties · Commercial) rather than generic "Services"
- **A "Case Studies" link inside every sector menu** (real weddings, real parties): strong social proof
- **"Next steps" conversion pages** per sector (`/wedding-marquee-hire/next-steps/`)
- **Brochure downloads** in the footer (PDF lead magnets)
- A product (structure) page per structure type, plus a flooring/accessories page
- Repeated, phone-first CTAs ("pick up the phone and let us do the rest")

### 7.6 What not to copy
Fews' text, photography, logos, video, award badges and the Karbon font files. We match the **quality bar, spacing, hierarchy and patterns**, with All in One Event Hire's own brand, imagery and copy.

---

## 8. Key findings that change the plan

1. **The live sitemap is `wp-sitemap.xml` (272 URLs), not `sitemap.xml`.** The briefed URL is a 2011 relic and should be retired.
2. **Online ordering cannot currently take payment.** There is no WooCommerce gateway. Whether online ordering of packages and products should exist in the new site, and how it gets paid for, is a **client business decision**.
3. **Two distinct payment journeys exist:** (a) basket checkout, which is broken, and (b) "pay against an AIO reference", which is live but has an unconfirmed gateway.
4. **The estimate flow is entirely on-site** (Gravity Forms), with no third-party estimate service. The new CMS form builder can replace it 1:1.
5. **The SEO foundations are weak** (no meta descriptions, missing H1s, junk URLs). The rebuild is an SEO *upside* if redirects are handled carefully.
6. **Compliance gaps:** an empty privacy policy, and tracking pixels running alongside personal-data forms.
7. The **blog has been dormant since 2021**. The CMS must make publishing easy, but the content plan is a client decision.
