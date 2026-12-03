# Pending client approvals and inputs

This is the single list of what the client (All in One Event Hire) still needs to **supply, decide or approve**. Each row says what was built in the meantime as a safe default, so nothing waits on an answer except the items marked **Blocking**. The numbers in brackets refer to the open questions in `docs/plan/04-seo-payments-delivery-risks.md`.

**Status key:**
- 🔴 **Blocking go-live:** launch cannot happen without it.
- 🟠 **Needed before go-live:** launch is possible, but with a known gap.
- 🟢 **Approve the default:** already built; confirm or request a change.

## A. Blocking go-live 🔴
| # | Item | Why it blocks | Current state / default | Owner |
|---|---|---|---|---|
| A1 | **Payment provider** used by "Pay Online" today, with test credentials and contract details [1] | Online card payment cannot be integrated or verified without it | The integration layer is complete and tested with the built-in sandbox. Production runs `PAYMENT_PROVIDER=none`, and "Pay Online" links to the **existing WordPress payment page**. Questions are in [PAYMENT-INFO-REQUEST.md](PAYMENT-INFO-REQUEST.md). | Client / Graphedia |
| A2 | **Privacy policy** text [21] | The site collects personal data (forms, orders); GDPR | The page shows a "content required" notice with contact details | Client + legal adviser |
| A3 | **Approval of the hire Terms & Conditions** [21] | Contract basis for online orders | The current site's terms were migrated verbatim to `/terms-conditions/` | Client + legal adviser |
| A4 | **Acceptance testing on staging** | The original WordPress site must not be decommissioned before this | Staging set-up is documented (DEPLOYMENT.md); test script in QA-REPORT.md | Client |
| A5 | **DNS control** for marqueehire.ie [27], **hosting** choice and budget [28] | No production environment without them | Recommended: an EU VM plus MongoDB Atlas M10, about €60–€90 a month (DEPLOYMENT.md) | Client |
| A6 | **Email sending account** (SMTP: Microsoft 365, Google Workspace or a transactional provider), with SPF, DKIM and DMARC [28] | Password resets, enquiry notifications and order emails | SMTP transport built and tested; production refuses to start without it | Client / IT |

## B. Needed before go-live 🟠
| # | Item | Current state / default | Owner |
|---|---|---|---|
| B1 | **Google Search Console + GA4 access**, with performance, links and indexing exports [25] | All 321 audited URLs are mapped and validated. URLs known only to GSC cannot be ruled out until the exports are run through `npm run seo:map -- --gsc …` | Client |
| B2 | **WordPress backup**: full files and database export (or host access) [26] | Needed for the launch checklist and as a fallback for 12 months | Client / Graphedia |
| B3 | **Opening hours** | Placeholder "Mon–Fri 9:00–17:30, Sat by appointment" in CMS → Settings | Client |
| B4 | **Tracking IDs** to use at launch: GA4 / GTM, Meta Pixel, Google Ads [24] | The GTM field is in CMS → Settings → Tracking. Tags load only after cookie consent. | Client |
| B5 | **Cloudflare Turnstile** keys (bot protection on forms) | Without them, forms rely on rate limits and a honeypot field | Client / developer |
| B6 | **Off-site backup bucket** (S3-compatible), separate from the host | The nightly backup container is built and its restore drill passed | Client / developer |
| B7 | **CMS users** (names, emails, roles) and agreement to the password rules [30] | One Super Admin is created at first deploy | Client |
| B8 | **Careers:** are the 4 roles from 2019 still open? [19] | Shown with a "please confirm" notice; JobPosting schema withheld | Client |
| B9 | **Image licences:** a COVID-era post image looks like third-party stock; usage rights for all migrated photos [13] | Flagged in README → "Content flagged for the client" | Client |

## C. Defaults built — please approve or request a change 🟢
| # | Decision | What was built | Ref |
|---|---|---|---|
| C1 | Online ordering model | **Request to book**: orders are confirmed by the office. Pay-now and deposit modes exist behind a setting. | [2] |
| C2 | Which products are orderable online | Every priced product is "online". Quote-only items go on a quote request. Changeable per product in the CMS. | [3] |
| C3 | Delivery | "To be confirmed by the office". Fixed county zones can be switched on in Settings → Online orders. | [4] |
| C4 | Hire rules | 72-hour standard period, 48 hours' notice, Christmas blackout dates, longest online hire limit (all in Settings) | [5] |
| C5 | Deposit policy | Deposit percentage and minimum are configurable; staff payment links handle balances | [6] |
| C6 | AIO payment reference format | `AIO` followed by digits (validated in Pay Online) | [7] |
| C7 | Customer accounts | Guest checkout only. Old `/my-account/` URLs redirect to the basket. | [8] |
| C8 | Historical WooCommerce orders and Gravity Forms entries | Not migrated (a CSV archive from WordPress is recommended) | [10] |
| C9 | Brand and typography | Purple identity kept and refined; free typefaces (Figtree + Cormorant Garamond) instead of licensing Karbon | [11] [12] |
| C10 | Navigation labels and order | Audience-led menu as proposed in the plan, fully editable in CMS → Navigation | [15] |
| C11 | Real Events / case studies section | Built (`/real-events/…`); one case study migrated | [16] |
| C12 | Testimonials | Names and locations published as on the current site, consolidated on `/testimonials/`; individual testimonial URLs 301 there | [17] |
| C13 | News archive | All posts kept at `/news/<slug>/` with 301s from the old URLs; tag, author and date archives consolidated | [18] |
| C14 | URL changes in the SEO map | 152 URLs kept, 161 redirected (one hop), `/test-page/` returns 410. Review `docs/seo/url-map.csv`, especially blog posts moving under `/news/`. | SEO report |
| C15 | Data retention | Form submissions per form (CMS → Forms), sent-email log 90 days, 404 log 180 days, audit log indefinitely | [22] |
| C16 | VAT number and receipt details on payment emails | Receipts show reference, amount and card brand/last 4. The VAT number can be added in Settings → Site once supplied. | [23] |
| C17 | CMS location | `https://www.marqueehire.ie/admin` (same application and origin as the site; `noindex`, no framing, optional office-IP restriction) | [29] |
| C18 | Editorial SEO | 6 long news headlines, the homepage title (74 characters) and 8 galleries with little text: shorten or extend in the CMS SEO panels | SEO validation |
| C19 | NAP: "Dublin" and "Wexford" show the same number | Only the Wexford address is used in LocalBusiness schema | [31] |
| C20 | Language | JavaScript with JSDoc and `@ts-check`, as the brief requested | [32] |

## D. Phase 2 (not in scope, recorded so they aren't lost)
- Live availability / inventory system [9].
- Accounting or quoting-system integration (Xero, Sage) [7].
- Customer accounts and order history [8].
- Second payment provider features (saved cards, recurring) once A1 is known.

When an item is answered, record the decision here (date, by whom) and close the related row in QA-REPORT.md §7.
