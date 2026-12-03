# CMS admin guide

The CMS lives at **https://www.marqueehire.ie/admin** in production (staging: https://staging.marqueehire.ie/admin; in development: http://localhost:3000/admin/). Everything on the public website comes from it: pages, sections, navigation, products, posts, galleries, testimonials, FAQs, team, case studies, careers, forms, contact details, social links, SEO and redirects.

## Signing in and security
- Accounts are created by a Super Admin or an Administrator (**Users**). Passwords must be at least 12 characters and are hashed with Argon2id. Long passphrases are encouraged (e.g. `lantern orchard velvet 42`). Common passwords and dressed-up variants (`Password2024!`, `P@ssw0rd…`), repeated or keyboard patterns, and passwords based on your name, email or the company name are refused. In production, passwords found in public data breaches are refused too.
- After 5 failed sign-ins the account is locked for 15 minutes. An administrator can unlock it early in **Users**.
- **Forgot your password?** on the sign-in page emails a single-use link that expires in 30 minutes. Administrators can also send a reset link from **Users**. Resetting a password signs that person out everywhere.
- **My profile** lists every device you're signed in on. You can sign out a single device or **Sign out everywhere**. A signed-out device loses access **immediately**.
- A session uses a 15-minute access token kept in memory (never in localStorage) and a rotating refresh cookie (httpOnly, SameSite=Strict). If a refresh token is reused, every session for that user is revoked.
- When a user's role or password changes, or the user is disabled, they are signed out everywhere immediately.
- Every change is written to the **Audit log**: who, what, when, the IP address and a field-level diff. Secrets are redacted.
- Security events are logged separately and can be filtered with **Security events** in the audit log: sign-ins, failures, lockouts, suspicious session reuse, permission denials, password resets, exports of personal data and rejected uploads.

## Roles
| Role | Can do |
|---|---|
| **Super Admin** | Everything, including editing role permissions and creating other Super Admins. The last Super Admin cannot be removed or demoted. |
| **Administrator** | All content, sales (enquiries, orders, payments), forms, settings, users and the audit log. Can view roles but not change their permissions. |
| **Editor** | Creates, edits, **publishes** and deletes all website content, media, navigation, SEO and redirects. Can view settings and forms. |
| **Content Manager** | Writes and edits content and media; views enquiries and customers. Can publish posts, galleries, testimonials, FAQs, team and case studies. **Pages, products and job adverts are saved as drafts** for an Editor to publish. Can view enquiries. Cannot delete media. |

Permissions are `module.read`, `module.write`, `module.publish` and `module.delete` across 21 modules. The Super Admin can adjust them for any role (**Roles & permissions**) or create custom roles, for example a "Blogger" role with posts only. The API enforces every permission; the menu only hides what a role can't use.

## Pages and the page builder
1. **Pages → New page**: enter a title and URL (it can start with a page-header section).
2. In the editor, the left column lists the page's **sections**:
   - drag the handle (or use the arrows) to reorder;
   - the eye icon shows or hides a section;
   - you can also duplicate or delete a section;
   - **Add section** opens the palette.
3. Select a section to edit it:
   - **Content** holds the heading, text, images, buttons, links and the items it lists;
   - **Section settings** holds background (white, ivory, stone, dark, brand or image with an overlay), alignment, top and bottom spacing, width, hide on mobile or desktop, and an anchor ID.
4. **Page settings & SEO** (top of the left column) holds the title, URL, template and the full SEO panel.
5. **Save draft** stores your work without touching the live site. **Preview** opens the draft on the real website through a private 30-minute link (marked noindex, never cached). **Publish** makes it live immediately.
6. Other tools:
   - **History** lists every published version; restore any of them into the draft.
   - **Discard** resets the draft to the live version.
   - **Unpublish** takes a page offline.
   - Core pages (home, contact and so on) keep a fixed URL and can't be deleted.
   - If you change the URL of a live page, a 301 redirect from the old URL is created automatically when you publish.
   - If two people edit the same page, the second save is refused with a "changed by someone else" message rather than silently overwriting.

**Section types:** hero, page header, trust bar, company intro, image with text, full-width image, video (YouTube/Vimeo/MP4), service cards, category showcase, product showcase, photo mosaic, why choose us, stats/counters, testimonials, team, case studies, gallery showcase, latest news, CTA banner, rich text, checklist, process steps, pill list, comparison table, FAQ, form (estimate/contact/careers), image grid, contact details, job list, and custom HTML/embed.

Every section has a fixed schema. There is no free-form HTML, apart from the **Custom HTML** section, which is sanitised on save *and* on output: no scripts, styles or event handlers, and iframes only from YouTube, Vimeo, Google Maps and Calendly. Links must be `/paths`, `https://`, `mailto:` or `tel:`.

**Section library:** select a section and click **Save to library** to reuse it later. The **Add section** palette then offers your saved sections under "From your section library". Inserting one makes a copy, so later changes to the library never alter pages that are already live.

## Collections
Services, products, categories, news & blog, galleries, testimonials, FAQs, team, case studies, careers and redirects all share the same screens:
- **List:** search, filters, pagination, reorder (drag) where order matters, duplicate (always creates a draft) and delete.
- **Edit:** a form generated from the content model, with a **Save & publish** button if your role allows publishing, a **Preview** for drafts (products, posts and case studies), and a **SEO** panel.

**Products** each have:
- SKU, categories, main image and gallery;
- **hire price** with what it is priced **per** (item, set, pack or hire for the standard rental period; per item per day; per metre; per m²);
- **availability** (available, limited, on request, unavailable) with an optional note;
- **specifications**;
- minimum and maximum online quantity;
- status and SEO.

"How customers get it" decides how a product is ordered. **Online** products are priced and ordered. **Quote** products are added to a quote request and priced by the office. A published online product must have a price.

## Media library
- Drag and drop or click to upload several files at once. Supported: images (JPEG, PNG, WebP, AVIF, GIF), video (MP4/WebM/MOV) and PDF. You can also add YouTube/Vimeo links.
- Images are optimised automatically: converted to WebP, capped at 2400px, with their dimensions recorded, a blur placeholder and the dominant colour. The website serves responsive sizes.
- SVG and files that don't match their extension are rejected.
- Edit alt text (required for accessibility and SEO), title, description, folder, tags and the focal point.
- Search, and filter by type or folder, or show only unused files.
- **Usage tracking:** each file lists every page or item that uses it. Files in use can't be deleted.
- **Replace** swaps the file everywhere it's used while keeping its ID.
- Storage: local disk by default. Set `MEDIA_PROVIDER=cloudinary` and `CLOUDINARY_URL` to store on Cloudinary and use its on-the-fly transformations.

## Navigation, settings and forms
- **Navigation:** header items (including the Product Hire mega menu), footer columns and legal links.
- **Website settings:** business name, logo, phone, email, address and map, opening hours, social links, header buttons, footer text, announcement bar (with optional schedule), online-order rules, payments, SEO defaults, tracking IDs and cookie-consent text.
- **Forms:** notification recipients, button and thank-you text, field labels and options, required flags and the retention period (GDPR).

All of these are live as soon as they're saved.

## SEO
Every page and content item has:
- SEO title and description (with live Google preview and length guidance);
- focus keyword;
- canonical override;
- Open Graph title, description and image;
- noindex and nofollow;
- schema type plus optional extra JSON-LD.

**SEO** has four tabs:
- **Page check:** every page with automatic checks for missing or long titles and descriptions, and a missing H1 section.
- **Site-wide settings:** the title template, default description and sharing image, organisation details for structured data, robots.txt additions, and search-engine verification codes.
- **404 monitor:** every website address that visitors or Google asked for and that doesn't exist, with hit counts, bot hits and the pages that link to it. It updates every minute.
  - **Create 301** sends it to the closest matching page. Don't send everything to the homepage; Google treats that as an error.
  - **Mark 410** if the page is gone for good, or **Ignore** it (scanner noise such as `wp-login.php` is ignored automatically).
- **Import / export redirects:** download every redirect as CSV, or upload one (`from,to,code,match,note`, or the SEO migration file's `existing_url,new_url` columns).
  - **Check** validates every row without saving.
  - **Import** applies it.

**Manage redirects** (301/302/410, exact or prefix matching, hit counts) keeps every redirect to **one hop** automatically:
- If you point a redirect at an address that is itself redirected, it is saved with the final destination.
- If you add a redirect for an address that other redirects point to, those are updated too.
- Loops are refused, a prefix rule on "/" (catch-all) is refused, and a "410 Gone" address can't be used as a destination.
- Full URLs on this site are stored as paths.

When you change the URL of a live page, the 301 from the old URL is created when you publish.

**Services** (weddings, corporate, parties, festivals and so on) feed the "What we do" cards. In the page builder, set a **Service cards** section's "Cards come from" option to **services** and the cards update automatically from this list.

## Sales
- **Enquiries:** every estimate request, contact message and job application, plus enquiries you log yourself with **Log enquiry** (phone, email, walk-in). Each one gets a reference such as `ENQ-2026-000123`.
  - **Filter** by status (open, new, contacted, quoted, won, lost, spam, archived), by who it's assigned to ("Assigned to me" or "Unassigned"), by follow-up (overdue, today, this week) and by event type, or search.
  - **Assign** an enquiry to a team member; they get an email.
  - **Notes & follow-ups:** schedule a follow-up date with a reminder note. Overdue follow-ups are shown in red and on the dashboard. Tick one off when it's done.
  - **History:** a timeline of every change: received, status, assignment, notes, follow-ups and quotes.
  - **Create quote** starts a quote prefilled from the enquiry.
  - **Export CSV** exports the current filter. It needs enquiries and customers access, and each export is logged because it contains personal data.
  - **Delete** handles GDPR erasure requests.
- **Quotes:** add priced lines (VAT per line: 23%, 13.5%, 9% or 0%), a discount and a deposit percentage. Totals are calculated by the system.
  - **Send to customer** emails the quote and moves the enquiry to "quoted".
  - **Accepted** marks the enquiry "won"; **Declined** records the outcome.
  - Changing a sent quote returns it to draft so you send the new price.
  - Accepted and declined quotes are locked; use **Revise** to make a new version.
  - Sent quotes expire automatically after their "valid until" date.
- **Customers:** one record per email address, created automatically from enquiries and online orders, or added by hand. Each record shows that customer's enquiries, quotes, orders and payments.
  - Tags and notes help with follow-up.
  - GDPR delete is refused while the customer has orders, because those must be kept for accounting.
- **Orders:** online orders show the hire dates, collection or delivery with site details, priced items, quote items and the charges breakdown.
  - **Confirm pricing:** enter prices for quote items and delivery, or add adjustments. Totals and VAT are recalculated.
  - **Request deposit / balance:** emails the customer a secure payment link. Payments then appear on the order automatically.
  - Workflow: (awaiting payment →) pending confirmation → confirmed / unavailable / cancelled → ready → out → returned → closed. Each step can email the customer.
- **Payments:**
  - every card payment, with status (from the payment provider only), card brand and last 4 digits, refunds, linked order, customer and payment link, plus the provider's event log;
  - **Check with provider** re-checks a payment;
  - **Refund** refunds through the provider (full or part; needs the refund permission);
  - **Record external refund** is for refunds made in the provider dashboard;
  - **Payment links** creates a fixed-amount link for an AIO reference, emailed to the customer;
  - **Export CSV** for accounts;
  - payments marked **Needs review** (the provider reported a different amount) are never treated as paid; check them in the provider dashboard.
- **Online payment settings** (Website settings):
  - **Pay online → handled by:** `legacy` (the existing payment page, used until the new provider is approved), `provider`, or `offline` (phone only).
  - **Online orders → payment:** request to book (default), full, or deposit.
  - Delivery pricing (to be confirmed by the office, or fixed fees by county), minimum order, damage waiver, and the longest hire bookable online.

## API
Developers can find the full API reference at `/api/docs` on the server and in [API.md](API.md).

## Operations
- **First run:** `npm run seed` imports the migrated content and creates the first Super Admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD`. If no password is set, one is generated and printed once. Running it again is safe. `npm run seed -- --reset` re-imports content collections and never touches users.
- **Required in production:** `MONGODB_URI`, `JWT_SECRET` (long and random; the application refuses to start with the development default), `SITE_URL`, `ADMIN_ORIGIN`, `ADMIN_URL` (used in reset emails) and `REVALIDATE_SECRET`. The application refuses to start with the development default for that one too.
- **Email:** enquiry notifications, assignments, quotes, password resets, order and payment emails are sent through the SMTP provider (`EMAIL_TRANSPORT=smtp`, docs/ENVIRONMENT.md). Each message is also logged in the `outboxes` collection with its delivery status for 90 days. Failed sends are retried automatically for several hours. Staging keeps emails in the log instead of sending them.
- **Backups:** nightly database and media backups go off-site automatically, plus one before every release. See [BACKUP-RESTORE.md](BACKUP-RESTORE.md). Deployment, rollback and monitoring are in [DEPLOYMENT.md](DEPLOYMENT.md), and the security checklist is in [SECURITY.md](SECURITY.md).
