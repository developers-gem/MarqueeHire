# Management API reference

_Generated from the route declarations (`src/server/routes/*.routes.js`) by `npm run docs`. Interactive version: `GET /api/docs`; machine-readable: `GET /api/docs/openapi.json` (OpenAPI 3.1, also saved as [openapi.json](openapi.json))._

REST API behind the CMS admin. JSON in/out; errors are `{ error: { code, message, details? }, requestId }`.

Authentication: POST /api/auth/login returns a 15-minute access token (send as `Authorization: Bearer …`) and sets an httpOnly, Secure, SameSite=Strict refresh cookie scoped to /api/auth; POST /api/auth/refresh rotates it (reuse revokes the session).

Authorisation: role-based; each endpoint lists the permission it needs (`x-permissions`).

Lists: `page`, `limit` (capped), `sort` (whitelisted field, prefix `-` for descending), `q` (search) and resource-specific filters; responses include `meta { total, page, limit, pages }`.

The website reads published content from the cached delivery API under /api/v1/public (not listed here).

## Conventions

- **Errors**: `{ "error": { "code", "message", "details": [{ "path", "message" }] }, "requestId" }`. 401 = not signed in / expired, 403 = missing permission (or CSRF/CORS block), 404, 409 = conflict/invalid transition/in use, 413 = too large, 422 = validation, 423 = account locked, 429 = rate limited.
- **Lists**: `page` (1-based), `limit` (capped per resource), `sort` (whitelisted field; prefix `-` for descending), `q` (case-insensitive search), plus the filters listed per endpoint. Response: `{ data: [...], meta: { total, page, limit, pages } }`.
- **Permissions**: `module.action` where action ∈ read / write / publish / delete. Default roles: Super Admin (all), Administrator (all except changing roles), Editor (website content, media, menus, SEO), Content Manager (drafts; publishes blog/galleries/testimonials/FAQs/team/case studies; reads enquiries & customers).
- **Rate limits** (per IP): management API `API_RATE_LIMIT`/min (default 300); sign-in & password reset `AUTH_RATE_LIMIT`/15 min (default 20); public writes (enquiries, forms, basket) 10/min.

## Endpoints (191)

### Auth

Sign-in, refresh-token rotation, password reset and session management. Refresh token: httpOnly, Secure, SameSite=Strict cookie `aio_rt` scoped to /api/auth; access token: 15-minute JWT sent as `Authorization: Bearer`.

| Method | Path | Access | Summary |
|---|---|---|---|
| POST | `/api/auth/login` | **public** | Sign in |
| POST | `/api/auth/refresh` | **public** | Rotate the refresh token and get a new access token |
| POST | `/api/auth/logout` | **public** | Sign out of this session |
| POST | `/api/auth/logout-all` | signed in | Sign out of every session (revokes all refresh tokens and access tokens) |
| POST | `/api/auth/forgot-password` | **public** | Request a password-reset email |
| POST | `/api/auth/reset-password` | **public** | Set a new password with a reset token |
| GET | `/api/auth/me` | signed in | Current user, role and permissions |
| PATCH | `/api/auth/me` | signed in | Update own name or password |
| GET | `/api/auth/sessions` | signed in | List my active sessions |
| DELETE | `/api/auth/sessions/{id}` | signed in | Sign out one of my sessions |

### Users

CMS user accounts. Only a Super Admin can create or edit Super Admins; the last active Super Admin is protected. Role, status or password changes sign the user out everywhere.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/users` | `users.read` | List users |
| POST | `/api/users` | `users.write` | Create a user |
| GET | `/api/users/staff` | `enquiries.read` | Active staff (for assignment pickers) |
| GET | `/api/users/{id}` | `users.read` | Get a user |
| PUT | `/api/users/{id}` | `users.write` | Update a user (role/status/password changes revoke their sessions) |
| DELETE | `/api/users/{id}` | `users.delete` | Delete a user |
| POST | `/api/users/{id}/send-password-reset` | `users.write` | Email the user a password-reset link |
| POST | `/api/users/{id}/unlock` | `users.write` | Clear a sign-in lockout |

### Roles & permissions

Roles are sets of permissions (`module.action`). Only roles.write holders (Super Admin by default) can change them.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/roles` | `roles.read` | List roles with user counts |
| POST | `/api/roles` | `roles.write` | Create a custom role |
| GET | `/api/roles/{id}` | `roles.read` | Get a role |
| PUT | `/api/roles/{id}` | `roles.write` | Update a role’s name and permissions |
| DELETE | `/api/roles/{id}` | `roles.delete` | Delete a custom role (not if assigned) |
| GET | `/api/permissions` | `roles.read` | Permission catalogue |

### Pages

Page builder. Each page has a draft working copy and a published snapshot; the website only ever serves the snapshot. Sections are validated against their schemas (see /api/sections/types).

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/pages` | `pages.read` | List pages |
| POST | `/api/pages` | `pages.write` | Create a draft page |
| GET | `/api/pages/{id}` | `pages.read` | Get a page (draft + published snapshot) |
| PUT | `/api/pages/{id}` | `pages.write` | Save the draft (live site unchanged) |
| DELETE | `/api/pages/{id}` | `pages.delete` | Delete a page (core pages cannot be deleted) |
| POST | `/api/pages/{id}/publish` | `pages.publish` | Publish the draft |
| POST | `/api/pages/{id}/unpublish` | `pages.publish` | Take a page offline (not the homepage) |
| POST | `/api/pages/{id}/discard` | `pages.write` | Reset the draft to the published version |
| POST | `/api/pages/{id}/duplicate` | `pages.write` | Duplicate as a new draft |
| POST | `/api/pages/{id}/preview` | `pages.read` | Signed 30-minute preview link for the draft |
| GET | `/api/pages/{id}/revisions` | `pages.read` | Published versions |
| POST | `/api/pages/{id}/revisions/{rev}/restore` | `pages.write` | Restore a version into the draft |

### Sections

Section types (schemas for the page builder) and the reusable section library (PageSection).

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/sections/types` | `pages.read` | All section types with JSON Schemas, labels and common settings schema |
| GET | `/api/sections` | `pages.read` | List library sections |
| POST | `/api/sections` | `pages.write` | Save a section to the library |
| GET | `/api/sections/{id}` | `pages.read` | Get a library section |
| PUT | `/api/sections/{id}` | `pages.write` | Update a library section |
| DELETE | `/api/sections/{id}` | `pages.delete` | Delete a library section |
| POST | `/api/sections/{id}/instantiate` | `pages.write` | Get a copy of a library section (new id) to insert into a page |

### Menus

Header (incl. mega menu), footer columns and legal links. Links are restricted to /paths, https, mailto and tel.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/menus` | `menus.read` | All menus |
| GET | `/api/menus/{key}` | `menus.read` | One menu |
| PUT | `/api/menus/{key}` | `menus.write` | Replace a menu |

### Media

Media library. Uploads: multipart `files[]` (max 20), images re-encoded to WebP ≤2400px with EXIF stripped, content sniffed, SVG blocked. Delete is refused (409) while an item is in use.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/media` | `media.read` | List/search media |
| GET | `/api/media/folders` | `media.read` | Folders with item counts |
| GET | `/api/media/{id}` | `media.read` | Media item with usage |
| PATCH | `/api/media/{id}` | `media.write` | Update alt text, title, description, folder, tags, focal point |
| DELETE | `/api/media/{id}` | `media.delete` | Delete (refused while in use) |
| POST | `/api/media/upload` | `media.write` | Upload files |
| POST | `/api/media/external` | `media.write` | Add a YouTube/Vimeo video by URL |
| POST | `/api/media/{id}/replace` | `media.write` | Replace the file, keeping the id |

### Services

Services. Requires services.* permissions; items with a status need services.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/services` | `services.read` | List services |
| POST | `/api/services` | `services.write` | Create a service |
| POST | `/api/services/reorder` | `services.write` | Set the display order of services |
| GET | `/api/services/{id}` | `services.read` | Get a service |
| PUT | `/api/services/{id}` | `services.write` | Update a service |
| DELETE | `/api/services/{id}` | `services.delete` | Delete a service |
| POST | `/api/services/{id}/duplicate` | `services.write` | Duplicate as a draft |

### Products

Products. Requires products.* permissions; items with a status need products.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/products` | `products.read` | List products |
| POST | `/api/products` | `products.write` | Create a product |
| GET | `/api/products/{id}` | `products.read` | Get a product |
| PUT | `/api/products/{id}` | `products.write` | Update a product |
| DELETE | `/api/products/{id}` | `products.delete` | Delete a product |
| POST | `/api/products/{id}/duplicate` | `products.write` | Duplicate as a draft |
| POST | `/api/products/{id}/preview` | `products.read` | Signed 30-minute preview link |

### Product categories

Product categories. Requires products.* permissions; items with a status need products.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/categories` | `products.read` | List product categories |
| POST | `/api/categories` | `products.write` | Create a category |
| POST | `/api/categories/reorder` | `products.write` | Set the display order of product categories |
| GET | `/api/categories/{id}` | `products.read` | Get a category |
| PUT | `/api/categories/{id}` | `products.write` | Update a category |
| DELETE | `/api/categories/{id}` | `products.delete` | Delete a category |
| POST | `/api/categories/{id}/duplicate` | `products.write` | Duplicate as a draft |

### Galleries

Galleries. Requires galleries.* permissions; items with a status need galleries.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/galleries` | `galleries.read` | List galleries |
| POST | `/api/galleries` | `galleries.write` | Create a gallery |
| POST | `/api/galleries/reorder` | `galleries.write` | Set the display order of galleries |
| GET | `/api/galleries/{id}` | `galleries.read` | Get a gallery |
| PUT | `/api/galleries/{id}` | `galleries.write` | Update a gallery |
| DELETE | `/api/galleries/{id}` | `galleries.delete` | Delete a gallery |
| POST | `/api/galleries/{id}/duplicate` | `galleries.write` | Duplicate as a draft |

### Testimonials

Testimonials. Requires testimonials.* permissions; items with a status need testimonials.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/testimonials` | `testimonials.read` | List testimonials |
| POST | `/api/testimonials` | `testimonials.write` | Create a testimonial |
| POST | `/api/testimonials/reorder` | `testimonials.write` | Set the display order of testimonials |
| GET | `/api/testimonials/{id}` | `testimonials.read` | Get a testimonial |
| PUT | `/api/testimonials/{id}` | `testimonials.write` | Update a testimonial |
| DELETE | `/api/testimonials/{id}` | `testimonials.delete` | Delete a testimonial |
| POST | `/api/testimonials/{id}/duplicate` | `testimonials.write` | Duplicate as a draft |

### Blog

News & blog. Requires posts.* permissions; items with a status need posts.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/blog` | `posts.read` | List news & blog |
| POST | `/api/blog` | `posts.write` | Create a article |
| GET | `/api/blog/{id}` | `posts.read` | Get a article |
| PUT | `/api/blog/{id}` | `posts.write` | Update a article |
| DELETE | `/api/blog/{id}` | `posts.delete` | Delete a article |
| POST | `/api/blog/{id}/duplicate` | `posts.write` | Duplicate as a draft |
| POST | `/api/blog/{id}/preview` | `posts.read` | Signed 30-minute preview link |

### FAQs

FAQs. Requires faqs.* permissions; items with a status need faqs.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/faqs` | `faqs.read` | List faqs |
| POST | `/api/faqs` | `faqs.write` | Create a faq |
| POST | `/api/faqs/reorder` | `faqs.write` | Set the display order of faqs |
| GET | `/api/faqs/{id}` | `faqs.read` | Get a faq |
| PUT | `/api/faqs/{id}` | `faqs.write` | Update a faq |
| DELETE | `/api/faqs/{id}` | `faqs.delete` | Delete a faq |
| POST | `/api/faqs/{id}/duplicate` | `faqs.write` | Duplicate as a draft |

### Team

Team. Requires team.* permissions; items with a status need team.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/team` | `team.read` | List team |
| POST | `/api/team` | `team.write` | Create a team member |
| POST | `/api/team/reorder` | `team.write` | Set the display order of team |
| GET | `/api/team/{id}` | `team.read` | Get a team member |
| PUT | `/api/team/{id}` | `team.write` | Update a team member |
| DELETE | `/api/team/{id}` | `team.delete` | Delete a team member |
| POST | `/api/team/{id}/duplicate` | `team.write` | Duplicate as a draft |

### Case studies

Case studies. Requires caseStudies.* permissions; items with a status need caseStudies.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/case-studies` | `caseStudies.read` | List case studies |
| POST | `/api/case-studies` | `caseStudies.write` | Create a case study |
| GET | `/api/case-studies/{id}` | `caseStudies.read` | Get a case study |
| PUT | `/api/case-studies/{id}` | `caseStudies.write` | Update a case study |
| DELETE | `/api/case-studies/{id}` | `caseStudies.delete` | Delete a case study |
| POST | `/api/case-studies/{id}/duplicate` | `caseStudies.write` | Duplicate as a draft |
| POST | `/api/case-studies/{id}/preview` | `caseStudies.read` | Signed 30-minute preview link |

### Careers

Careers. Requires jobs.* permissions; items with a status need jobs.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/jobs` | `jobs.read` | List careers |
| POST | `/api/jobs` | `jobs.write` | Create a vacancy |
| GET | `/api/jobs/{id}` | `jobs.read` | Get a vacancy |
| PUT | `/api/jobs/{id}` | `jobs.write` | Update a vacancy |
| DELETE | `/api/jobs/{id}` | `jobs.delete` | Delete a vacancy |
| POST | `/api/jobs/{id}/duplicate` | `jobs.write` | Duplicate as a draft |

### Redirects

Redirects. Requires seo.* permissions; items with a status need seo.publish to go live or to edit a live item.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/redirects` | `seo.read` | List redirects |
| POST | `/api/redirects` | `seo.write` | Create a redirect |
| GET | `/api/redirects/{id}` | `seo.read` | Get a redirect |
| PUT | `/api/redirects/{id}` | `seo.write` | Update a redirect |
| DELETE | `/api/redirects/{id}` | `seo.delete` | Delete a redirect |
| POST | `/api/redirects/{id}/duplicate` | `seo.write` | Duplicate as a draft |

### Enquiries

Enquiry capture and management. Visitors submit via POST /api/enquiries (public, rate-limited) or the website’s CMS forms; staff manage status, assignment, follow-ups, notes and export. Every change is added to the enquiry history.

| Method | Path | Access | Summary |
|---|---|---|---|
| POST | `/api/enquiries` | **public** | Submit an enquiry (website visitors) |
| GET | `/api/enquiries` | `enquiries.read` | List enquiries |
| POST | `/api/enquiries/manual` | `enquiries.write` | Log an enquiry taken by phone/email/walk-in |
| GET | `/api/enquiries/export.csv` | `enquiries.read` + `customers.read` | Export enquiries as CSV (same filters as the list) |
| GET | `/api/enquiries/{id}` | `enquiries.read` | Enquiry with notes, follow-ups, history, customer and quotes |
| PATCH | `/api/enquiries/{id}` | `enquiries.write` | Change status, assignee or details |
| DELETE | `/api/enquiries/{id}` | `enquiries.delete` | Delete an enquiry (GDPR erasure) |
| GET | `/api/enquiries/{id}/history` | `enquiries.read` | Enquiry history timeline (newest first) |
| POST | `/api/enquiries/{id}/notes` | `enquiries.write` | Add an internal note |
| POST | `/api/enquiries/{id}/follow-ups` | `enquiries.write` | Schedule a follow-up |
| PATCH | `/api/enquiries/{id}/follow-ups/{fid}` | `enquiries.write` | Complete or reschedule a follow-up |

### Quotes

Quotations with server-computed totals (VAT per line, discount, deposit). Workflow: draft → sent → accepted/declined/expired. Editing a sent quote returns it to draft; accepting marks the enquiry won.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/quotes` | `quotes.read` | List quotes |
| POST | `/api/quotes` | `quotes.write` | Create a quote |
| GET | `/api/quotes/{id}` | `quotes.read` | Get a quote |
| PUT | `/api/quotes/{id}` | `quotes.write` | Update a quote (not accepted/declined) |
| DELETE | `/api/quotes/{id}` | `quotes.delete` | Delete a draft/declined/expired quote |
| POST | `/api/quotes/from-enquiry` | `quotes.write` | Draft a quote prefilled from an enquiry |
| POST | `/api/quotes/{id}/send` | `quotes.publish` | Email the quote to the customer |
| POST | `/api/quotes/{id}/status` | `quotes.write` | Mark accepted, declined, expired or back to draft |
| POST | `/api/quotes/{id}/duplicate` | `quotes.write` | Create a revised copy |

### Customers

Customer records (unique by email), linked from enquiries, quotes, orders and payments.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/customers` | `customers.read` | List customers |
| POST | `/api/customers` | `customers.write` | Create a customer |
| GET | `/api/customers/{id}` | `customers.read` | Customer with enquiries, quotes, orders and payments |
| PUT | `/api/customers/{id}` | `customers.write` | Update a customer |
| DELETE | `/api/customers/{id}` | `customers.delete` | Delete a customer (GDPR); refused while they have orders |
| POST | `/api/customers/{id}/notes` | `customers.write` | Add a staff note |

### Orders

Online request-to-book orders. Created by the website checkout; staff move them through pending_confirmation → confirmed → ready → out → returned → closed (or unavailable/cancelled).

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/orders` | `orders.read` | List orders |
| GET | `/api/orders/{id}` | `orders.read` | Order with payments and allowed next statuses |
| PATCH | `/api/orders/{id}/status` | `orders.write` | Move an order to its next status (optionally emailing the customer) |
| POST | `/api/orders/{id}/notes` | `orders.write` | Add a staff note |
| PUT | `/api/orders/{id}/pricing` | `orders.write` | Confirm prices the website could not calculate (quote-only items, delivery) and adjustments |
| POST | `/api/orders/{id}/payment-request` | `orders.write` + `payments.write` | Email the customer a secure payment link for this order (balance, deposit or full) |

### Payments

Transaction records. Statuses are set only by the provider (signed webhooks + server-side verification), never by staff or browsers. Refunds through the provider API need payments.publish; recording an external refund needs payments.write.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/payments` | `payments.read` | List payments |
| GET | `/api/payments/summary` | `payments.read` | Dashboard figures: received today/30 days, failures, pending, refunds, open payment links, recent webhooks, provider |
| GET | `/api/payments/export.csv` | `payments.read` | Export payments as CSV (same filters as the list) |
| POST | `/api/payments/reconcile` | `payments.write` | Re-check every pending payment with the provider now |
| GET | `/api/payments/{id}` | `payments.read` | Payment with refunds, status history, webhook events and linked order/customer/payment link |
| POST | `/api/payments/{id}/verify` | `payments.write` | Check the payment’s status with the provider (server-to-server) |
| POST | `/api/payments/{id}/refunds` | `payments.publish` | Refund through the provider (full or partial) |
| POST | `/api/payments/{id}/manual-refunds` | `payments.write` | Record a refund made outside the API (provider dashboard, bank transfer) |

### Payment links

Secure pay links (/pay/{token}) with a fixed amount and reference, emailed to the customer. Tokens are stored hashed; resending issues a new link and disables the old one.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/payment-requests` | `payments.read` | List payment links |
| POST | `/api/payment-requests` | `payments.write` | Create (and email) a payment link — for an AIO reference, order or quote |
| POST | `/api/payment-requests/{id}/resend` | `payments.write` | Re-send with a fresh link |
| POST | `/api/payment-requests/{id}/cancel` | `payments.write` | Cancel an open link |

### SEO

Site-wide SEO settings (SEOSettings) and the page SEO audit. Per-item SEO is on each page/collection item; redirects are under /api/redirects.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/seo/settings` | `seo.read` | Site-wide SEO settings |
| PUT | `/api/seo/settings` | `seo.write` | Update site-wide SEO settings |
| GET | `/api/seo/overview` | `seo.read` | SEO health check for every page |
| GET | `/api/seo/redirects/export` | `seo.read` | Download every redirect as CSV |
| POST | `/api/seo/redirects/import` | `seo.write` | Import redirects from CSV (from,to,code,match,note — or the url-map.csv columns). Same chain/loop checks as the editor; dryRun validates only. |
| GET | `/api/seo/not-found` | `seo.read` | 404 monitor: URLs requested on the website that matched nothing |
| PATCH | `/api/seo/not-found/{id}` | `seo.write` | Ignore / un-ignore a 404 entry |
| DELETE | `/api/seo/not-found/{id}` | `seo.delete` | Remove a 404 entry |

### Website settings

WebsiteSettings groups: site (business & contact details, social links), header, footer, announcement, commerce, payments, tracking, consent.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/settings` | `settings.read` | All settings groups |
| GET | `/api/settings/{group}` | `settings.read` | One settings group |
| PUT | `/api/settings/{group}` | `settings.write` | Replace a settings group (validated against its schema) |

### Forms

Website form definitions (estimate, contact, careers): fields, recipients, copy and retention.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/forms` | `forms.read` | List forms |
| GET | `/api/forms/{key}` | `forms.read` | Get a form |
| PUT | `/api/forms/{key}` | `forms.write` | Update a form |

### Admin support

Editor schemas, reference lookups, dashboard and the audit/security log.

| Method | Path | Access | Summary |
|---|---|---|---|
| GET | `/api/schemas` | `dashboard.read` | JSON Schemas that drive the admin editors |
| GET | `/api/lookup/{collection}` | `dashboard.read` | Options for reference pickers |
| GET | `/api/dashboard` | `dashboard.read` | Dashboard counts and recent activity (filtered by permission) |
| GET | `/api/audit` | `audit.read` | Audit and security log |

## Website delivery API (`/api/v1/public`)

Read-only, cached JSON the website renders from (published content only; drafts need a signed preview token): `bootstrap`, `pages/by-path`, `categories`, `products`, `posts`, `galleries`, `testimonials`, `team`, `case-studies`, `jobs`, `faqs`, `services`, `forms/:key`, `search`, `sitemap(.xml)`, `robots.txt`, `redirects/*`; writes: `forms/:key/submissions` (creates an Enquiry), `basket/*`, `checkout`, `payments/reference`. Payment webhooks: `POST /api/v1/webhooks/payments/:provider` (signature-verified, raw body).
