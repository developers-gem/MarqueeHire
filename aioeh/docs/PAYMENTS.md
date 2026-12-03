# Product hire, online ordering and payments

The client's payment provider is **not confirmed**. See [PAYMENT-INFO-REQUEST.md](PAYMENT-INFO-REQUEST.md) for what we need from them. The payment code is provider-agnostic and fully tested against the built-in **sandbox gateway**. The existing Graphedia "Pay Online" page **stays live** (settings mode `legacy`) until the new provider is configured, tested and approved.

## 1. Investigation findings

| Question | Finding |
|---|---|
| Current payment provider | **Unknown.** "Pay Online" (`/payment_form/payment-form/`) is Graphedia's custom plugin `wp-payments-quickpay-multiform`. The provider hand-off happens server-side after submission. We did not submit a payment, and the page shows no provider name. The plugin name is not evidence of a provider. |
| Existing payment URL / integration | The form posts to `admin-ajax.php` (`action=payments_form`) and then redirects to a hosted payment page. The target URL is only revealed after submission. |
| Full or deposit | **Unknown.** The current form takes any amount ≥ €10 against an AIO reference (deposits and balances on quotes). |
| Linked to quotes, orders or invoices | It is pay-by-reference: an "AIO…" number from a quote or invoice. The WooCommerce shop has **no gateway enabled**, so orders cannot currently be paid online. |
| Currency | EUR |
| Confirmation process | **Unknown.** It is presumably a provider or plugin email to the office. To be confirmed. |

These findings come from the Phase 1 audit (`docs/plan/01-…` §6, `04-…` §J). The live site could not be re-checked from this environment. Re-checking could only reconfirm the same visible facts anyway, because the provider is only revealed by a real submission.

## 2. Catalogue and ordering rules

**Each product has:**
- name, SKU, categories, description;
- main image plus a gallery;
- hire price ex VAT and a **pricing unit**: per item, set, pack or hire (for the standard rental period); per item per day (multiplied by hire days); per metre; per m²;
- **availability**: available, limited, on request, or unavailable;
- availability note;
- specifications (label/value);
- minimum and maximum online quantity, and case size;
- status and SEO.

**How products are ordered:**
- **Order mode** `online` puts the product in a priced order. `quote` puts it on a quote request in the same basket; it is never priced online.
- Products that are "on request", or have no price, are automatically treated as quote items. Unavailable items cannot be added.

**Catalogue pages:**
- category, listing and detail pages;
- search across name, highlights, SKU and specifications;
- filters for order type, availability and price range, with counts;
- sorting by featured, name, price or newest;
- gallery with lightbox;
- related products (same category first, orderable items preferred).

**Basket and checkout:**
- add, update and remove items, with min/max quantities enforced;
- hire start and return dates, checked against notice period, closed dates and the maximum online length;
- collection or delivery (with county), then a delivery address and site notes at checkout;
- review the order, accept terms, submit.

**Charges** are calculated by the server with `calculateCharges()` in `src/shared/hire.js`:
- items (per-day units × days);
- delivery: `quote` means "to be confirmed"; `zones` means a fee per county, optionally free over a threshold;
- optional damage waiver %;
- VAT;
- minimum order.

**What is paid at checkout** (setting Commerce → Online order payment):

| Mode | Behaviour |
|---|---|
| `request` (default, approved model) | No payment at checkout. The order is "pending confirmation". The office confirms availability and prices anything to be confirmed (Orders → Confirm pricing), then **emails a secure payment link** for a deposit, the balance or the full amount. |
| `full` / `deposit` | The customer pays on the provider's hosted page before the order joins the confirmation queue (`pending_payment` → `pending_confirmation`). A failed or abandoned payment can be retried from the order page. |

Whatever the mode, **orders containing quote items or delivery still to be priced never charge at checkout**. They fall back to `request`, and an **enquiry** is created automatically so sales can price them.

## 3. Payment architecture

```
browser ──(1) POST checkout / pay ──▶ API ──(2) createSession (server-side, amount from server) ──▶ provider
browser ◀──(3) redirect to the provider's HOSTED page (card + 3-D Secure entered there, never on our site)
provider ──(4) signed webhook ──▶ POST /api/v1/webhooks/payments/:provider
                                    verify signature → store event once (provider+eventId unique) → retrieve() from the provider → apply status
browser ──(5) return page ──▶ GET /api/v1/public/payments/:id/status?t=…  (pending? → server asks the provider again; the browser's word is never used)
API ──(6) every 5 min: reconcile() re-checks stale pending payments (missed webhooks) and expires abandoned sessions
```

**Security requirements and how each is met:**
- **No card data reaches us.** Payment is on a hosted page only. We store the provider's reference, status, and the brand plus last 4 digits the provider reports. A test asserts that no full card number or CVC exists anywhere in the database.
- **The browser is never trusted.** Statuses change only from verified webhooks or server-to-server `retrieve()`. A correctly signed "succeeded" event is still re-checked with the provider. Return-URL parameters are ignored.
- **Amounts are server-authoritative.** If the provider reports a different amount or currency, the payment is **flagged** ("needs review") and not marked paid.
- **Webhook verification.** HMAC signature with a timestamp (5-minute tolerance). Rejected events are logged as security alerts. Replays are deduplicated via the `webhookevents` collection, with payloads stored redacted.
- **Idempotency:**
  - checkout `Idempotency-Key`, so one order per attempt;
  - payment session creation (per payment);
  - Pay Online and payment links;
  - refunds (`Idempotency-Key` per refund, and the provider receives `paymentId:key`).
- **State machine** (`services/payments/index.js`):
  - `created → pending → succeeded | failed | cancelled | expired`;
  - `succeeded → partially_refunded → refunded`;
  - a late success after a failure or expiry is accepted, because the provider is authoritative.
- **Failed payments.** The failure reason is stored and shown to the customer, the office is emailed, and the customer can retry (orders) or start again (Pay Online, payment link).
- **Refunds.** Full or partial, through the provider API (`payments.publish`). The refund is pending until the provider confirms it. Refunds made in the provider dashboard can be recorded manually (`payments.write`). Every refund is in the security log.
- **Payment links.** Fixed amount and reference, stored as a SHA-256 hash of a 256-bit token, with expiry. Resending invalidates the old link, and a link can't be paid twice.
- **Transaction records.** Each payment keeps its full event history (source: api, webhook, verify, reconcile, staff), refunds and linked order, customer and link. Admin payment history has filters and CSV export.

**Admin (Payments):**
- tiles: received today and over 30 days, failures, awaiting the provider, needs review, open links;
- transactions filtered by status, type, refund status, date and flag, plus search;
- detail drawer: amounts, dates, card, provider reference, linked records, status history and provider events. Actions: **Check with provider**, **Refund**, **Record external refund**;
- **Payment links** tab (create, resend, cancel) and a **Provider events** tab.

**Orders:** charges breakdown, delivery and site details, quote items, **Confirm pricing**, and a payment panel (total, paid, balance, request a deposit or balance, payments, links).

**Permissions:**

| Permission | Allows |
|---|---|
| `payments.read` | View |
| `payments.write` | Verify, links, record external refunds, reconcile |
| `payments.publish` | Refunds through the provider |
| `orders.write` + `payments.write` | Request payment for an order |

By default only Super Admin and Administrator have payment permissions.

## 4. Sandbox testing

The **sandbox gateway** behaves like a hosted-payment provider: server-side sessions, its own card page with 3-D Secure, signed webhooks, retrieve and refunds. It runs when `PAYMENT_PROVIDER=sandbox`. It **refuses to start on the live site**: production mode needs `PAYMENT_SANDBOX_ALLOWED=true`, which is for staging only.

1. In `.env`, set `PAYMENT_PROVIDER=sandbox` and `PAYMENT_WEBHOOK_SECRET=<random 32+ chars>`.
2. Optionally set `SANDBOX_WEBHOOK_URL` to deliver webhooks over HTTP (staging). Left empty, delivery is in-process.
3. In the CMS, go to Website settings → Pay online and set **mode = provider**. Optionally set Online orders → payment to `full` or `deposit`.
4. Pay Online, check out or open a payment link. You land on the sandbox page at `/api/v1/sandbox-gateway/pay/…`.

| Card | Result |
|---|---|
| 4242 4242 4242 4242 / 5555 5555 5555 4444 | Success |
| 4000 0027 6000 3184 | 3-D Secure challenge (approve or fail) |
| 4000 0000 0000 0002 | Declined |
| 4000 0000 0000 9995 | Insufficient funds |
| 4000 0000 0000 0069 | Expired card |

Use any future expiry and any 3-digit code.
- Tick **"Don't send the webhook"** to test server-side verification on the return page.
- **Cancel and return** tests cancellation.

**Automated tests:**
- `tests/api/payments.test.js`, 30 tests covering:
  - session creation and idempotency;
  - success, decline, insufficient funds, 3-D Secure, cancel, and lost-webhook verification;
  - the browser being unable to fake success;
  - webhook security: missing, invalid, stale and wrong-secret signatures; signed-but-unconfirmed events; replay; amount mismatch;
  - refunds: permission, idempotency, partial and full, over-refund, manual;
  - reconcile and expiry, admin verify;
  - payment links: hashing, fixed amount, reuse, resend, expiry, cancel;
  - ordering rules: quantities, unavailable items, dates, per-day pricing, request-to-book with delivery to price, enquiry creation, idempotent checkout, office pricing then link then paid, pay-now with failure and retry, deposit, fallback, delivery zones;
  - admin dashboard and export, catalogue filters and facets, product CMS validation.
- `tests/e2e/payments.test.mjs`: real browser journeys covering Pay Online with 3-D Secure, pay-now with a declined card then retry, a payment link, and an admin partial refund.

## 5. Adding the approved provider

1. Create `src/server/services/payments/<provider>.js` implementing the contract in `provider.js`:
   - `createSession` (hosted page, server-side, idempotency key);
   - `retrieve` (server-to-server status, amount, currency, card brand/last4, refunds);
   - `parseWebhook` (**verify the provider's signature first**, then normalise the event);
   - `refund` (if supported);
   - `capabilities`.
2. Register it in `REGISTRY` in `provider.js`, and add its name to the `PAYMENT_PROVIDER` enum in `config.js`.
3. Configure the provider's webhook URL as `https://<api-host>/api/v1/webhooks/payments/<provider>` and put the secret in `PAYMENT_WEBHOOK_SECRET`. Put API keys in the hosting platform's secret store, never in git or the CMS.
4. Add contract tests for the adapter (signature verification, status mapping, refunds) using the provider's test mode or recorded fixtures. Most of `payments.test.js` drives our own API and applies unchanged. The parts that use the sandbox's hosted page and webhook signer (`payAtGateway`, `signWebhook`) need provider equivalents. Then run the e2e journeys on staging with the provider's test cards.
5. If the provider has no partial refunds or no retrieve API, set `capabilities` accordingly. The admin hides unsupported actions, and refunds are then recorded manually.

## 6. Deployment and cutover

**Keep the existing flow running.** Until approval, `payments.mode = legacy`, and "Pay Online" links to the existing Graphedia page (`payments.legacyUrl`).

**Important:** when DNS for marqueehire.ie moves to the new site, the old WordPress payment page must stay reachable. Either:
- keep WordPress running on a subdomain (e.g. `pay.marqueehire.ie`, with the plugin configured for that host) and update `payments.legacyUrl`; or
- have Graphedia provide the provider's direct hosted payment URL.

Agree this with Graphedia **before** DNS cutover.

**Environment for production:**

| Variable | Value |
|---|---|
| `PAYMENT_PROVIDER` | `none` until approved, then the provider's name |
| `PAYMENT_WEBHOOK_SECRET` | Required (24+ characters) whenever a provider is enabled; the API refuses to start without it |
| `PUBLIC_WRITE_RATE_LIMIT` | 10 |
| `SITE_URL` | Return URLs and payment links |
| `ADMIN_URL` | Admin address |

Do not set `PAYMENT_SANDBOX_ALLOWED` on production.

**Staging:** `NODE_ENV=production`, `PAYMENT_PROVIDER=sandbox` (or the provider in test mode), `PAYMENT_SANDBOX_ALLOWED=true`.

**Go-live checklist:**
1. Provider test credentials work on staging, and all tests and e2e pass.
2. The client approves test transactions (success, decline, 3-D Secure, refund) visible in both the admin and the provider dashboard.
3. Switch production `PAYMENT_PROVIDER` and the live keys. Make one low-value live payment and refund it.
4. In the CMS, set Website settings → Pay online → **mode = provider**. This is instant and reversible: set back to `legacy` to roll back. Optionally change Online orders → payment.
5. Watch Payments → Provider events and the Security log for the first days.
6. Retire the legacy page only after the client confirms.

**Operations:**
- **Reconciliation** runs every 5 minutes. **Check pending** in the admin runs it on demand.
- "Needs review" payments, where the provider amount differs, must be checked in the provider dashboard.
- **Email:** receipts, failure notices, refund notices, payment links and order emails are queued in the outbox until the email provider is connected. Payment links **must** be delivered, so connect email before go-live.
