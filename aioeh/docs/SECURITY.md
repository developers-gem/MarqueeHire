# Security audit and checklist

**Scope:**
- the public website, CMS and API, all served by one Next.js application (pages, `src/proxy.js`, the native HTTP kernel in `src/server/http`);
- the content/management API;
- the CMS admin;
- payments and webhooks;
- uploads;
- MongoDB;
- the deployment stack: Docker, Caddy, backups and CI.

**Method:** a code review against the OWASP Top 10 (2021) and the OWASP ASVS L2 areas below, followed by automated attack tests against a running stack. Every control has an automated test that runs in CI.

**Result:** 11 findings, all fixed in this phase. No known open vulnerabilities, and `npm audit` reports 0. The production configuration items at the end are the client's or host's to complete before go-live.

## 1. Findings fixed in this phase

| # | Area | Finding | Severity | Fix | Test |
|---|---|---|---|---|---|
| S1 | Session management | Signing out a device, or logging out, left that device's 15-minute access token usable until it expired | Medium | Access tokens are bound to their session (`sid`). A revoked or expired session is refused immediately (`middleware/auth.js`). | `auth.test.js` – sessions… stop working at once |
| S2 | XSS (defence in depth) | The website CSP allowed `script-src 'unsafe-inline'`, so CSP gave no protection against injected script | Medium | Per-response **nonce** plus `'strict-dynamic'`. Only React's hydration scripts and the consent snippet carry it. Added `object-src 'none'` and `upgrade-insecure-requests`. Clients cannot inject a nonce. | `e2e/security.test.mjs` (fresh nonce per response, every script carries it, zero violations in a real browser) |
| S3 | Logging (A09) | Request logs contained the `x-revalidate-secret` header and payment-link tokens in URLs | Medium | Redacted secret and signature headers. URLs are masked (`/payment-requests/[redacted]`, `?t=`/`?preview=`). Request logs are reduced to method, URL, IP and user agent. | `owasp.test.js` A09, `security.test.js` |
| S4 | API abuse | No rate limit on public **read** endpoints (scraping, search abuse) | Low | `PUBLIC_READ_RATE_LIMIT` (600/min per visitor IP). The SSR server's own calls (private IP, no XFF) are exempt. | `ratelimit.test.js` |
| S5 | Passwords (A07) | The policy was length plus three hard-coded words | Low | NIST 800-63B checks: refuses common passwords, including leet/suffix variants (`P@ssw0rd2024!`), repeats, keyboard runs, and passwords built from the user's name or email or the company name. Optional breached-password check (`PASSWORD_BREACH_CHECK`, HIBP k-anonymity). | `password.test.js`, `owasp.test.js` A07 |
| S6 | Dependencies (A06) | `cross-spawn` (critical, transitive via argon2 → cross-env). The first nodemailer version chosen had 4 advisories. | Critical / High | Updated to patched versions. `npm audit` is 0 and CI fails on high or critical. | CI `npm audit --audit-level=high` |
| S7 | Misconfiguration (A05) | The admin served by the API itself (`/admin`) was refused by CORS unless `ADMIN_ORIGIN` exactly matched the API host | Low (availability) | Same-origin requests are always allowed. Foreign origins are still refused server-side. | `owasp.test.js` A05, admin e2e |
| S8 | Information exposure | `/.git/...` and dotfile paths on the website were 301-redirected (trailing slash) instead of refused | Info | Dotfile paths return 404 immediately (`/.well-known/` excepted). | `e2e/security.test.mjs` |
| S9 | Missing functionality → security impact | No real email transport, so password-reset emails could not be delivered in production | High (operational) | SMTP transport with outbox audit trail, retries and startup verification. Production refuses to start without it unless explicitly overridden for staging. | `email.test.js` (real SMTP session) |
| S10 | Timing side channel | Revalidation-secret comparison used `!==` | Info | `crypto.timingSafeEqual` everywhere a shared secret is compared | — |
| S11 | Deployment config | A blank environment variable followed by a `# comment` in an env file would become the value, e.g. `BASIC_AUTH='# user:password…'` putting production behind a password | Medium (found during the deployment rehearsal) | All env templates keep comments on their own lines. `docker compose config` is checked. | Deployment rehearsal (docs/QA-REPORT.md) |

## 2. Controls by category (what exists and how it is tested)

| OWASP area | Controls | Automated evidence |
|---|---|---|
| **Authentication** | <ul><li>Argon2id (64 MiB, t=3).</li><li>12–200 character passwords with the NIST checks above.</li><li>Lockout after 5 failures for 15 minutes, with a security alert.</li><li>Generic errors (no account enumeration) and timing equalised with a dummy hash.</li><li>Reset tokens are single-use, stored hashed and expire in 30 minutes; a reset signs the user out everywhere.</li></ul> | `auth.test.js` (17), `password.test.js` |
| **JWT** | <ul><li>HS256 pinned (`algorithms: ['HS256']`); issuer, audience and `typ` checked.</li><li>15-minute expiry; `tokenVersion` revocation and session binding.</li><li>Preview tokens use a separate audience and can never authenticate.</li><li>Production refuses to start with the development secret; the secret is at least 32 characters.</li></ul> | `alg:none`, forged-secret, wrong-algorithm, expired and preview-as-access tests |
| **Session / refresh** | <ul><li>Opaque refresh token, stored only as SHA-256.</li><li>httpOnly, Secure and SameSite=Strict cookie, path `/api/auth`.</li><li>Rotation with reuse detection: reuse revokes the whole family.</li><li>Per-device list and revoke.</li></ul> | `auth.test.js` |
| **Access control / privilege escalation** | <ul><li>Every route must declare `auth`, or registration throws.</li><li>Deny by default.</li><li>21 modules × read/write/publish/delete.</li><li>The last Super Admin is protected; only a Super Admin can grant Super Admin.</li><li>Unknown fields are rejected (cannot self-assign a role).</li><li>Server-managed fields cannot be mass-assigned.</li><li>Customer documents (orders, payments, payment links) need a 128-bit token.</li><li>Session ids are scoped to their owner.</li></ul> | `security.test.js`: every protected route returns 401 without a token and 403 without the permission (generated from the route registry); `owasp.test.js` A01; `operations.test.js` |
| **Injection** | <ul><li>Zod validation on every input.</li><li>`$`/`.` keys stripped from bodies.</li><li>`strictQuery`.</li><li>Regex input escaped.</li><li>Ids validated before queries.</li><li>No `eval` or shell calls.</li><li>No SSRF surface: every outbound URL is fixed or comes from env.</li></ul> | `security.test.js`, `owasp.test.js` A03 |
| **XSS** | <ul><li>React escaping.</li><li>Rich text sanitised on save **and** on output (no script, style or event handlers; iframe allow-list).</li><li>JSON-LD escaped (`<` → `<`).</li><li>Emails HTML-escaped, and only http(s) links become buttons.</li><li>Per-request CSP nonce with `strict-dynamic` on every page, website and CMS (set by `src/proxy.js`); `default-src 'none'` on API responses.</li></ul> | `public.test.js`, `operations.test.js`, `email.test.js`, `e2e/security.test.mjs` |
| **CSRF** | <ul><li>Admin cookie endpoints require the custom `X-Requested-With` header (forces a CORS preflight) plus an Origin allow-list.</li><li>The basket cookie is SameSite=Lax.</li><li>The kernel parses JSON bodies only (form bodies only on the sandbox gateway, which is disabled in production).</li><li>CORS rejects foreign origins **server-side** (403), not just in the browser.</li></ul> | `owasp.test.js` A05, `auth.test.js` |
| **File uploads** | <ul><li>Magic-byte sniffing (extension must match content).</li><li>SVG refused.</li><li>Size limits: 25 MB images, 200 MB video.</li><li>Images re-encoded to WebP by sharp, which strips metadata and payloads; pixel limit enforced.</li><li>Random server-side names, never user paths.</li><li>Served with `nosniff` from a cookieless path.</li><li>Rejections security-logged.</li></ul> | `security.test.js` uploads, `content.test.js` |
| **API abuse / rate limiting** | <ul><li>Management API 300/min per signed-in user (per IP when anonymous, so one office IP never throttles its staff); per IP: sign-in and reset 20 per 15 min (plus account lockout), public writes 10/min, public reads 600/min.</li><li>1 MB JSON body limit.</li><li>Idempotency keys on checkout and payments.</li><li>Payment webhooks: HMAC signature, 5-minute tolerance, replay dedupe, amount re-verification with the provider.</li></ul> | `ratelimit.test.js`, `payments.test.js` (30) |
| **Database** | <ul><li>Least-privilege application user (`readWrite` on `aioeh` only).</li><li>Auth on.</li><li>Not exposed outside the Docker network.</li><li>TLS with Atlas.</li><li>Personal data minimised: sent mail expires after 90 days, 404 log after 180 days, form retention periods configurable.</li><li>No card data is ever stored.</li></ul> | Deployment rehearsal (restore drill); `docs/DATABASE.md` |
| **Secrets / exposed env** | <ul><li>Config only from environment; Zod-validated at boot.</li><li>Production refuses development defaults for `JWT_SECRET` and `REVALIDATE_SECRET`, refuses the sandbox gateway, and requires the webhook secret and email transport.</li><li>`.env*` and `deploy/env/*.env` are git-ignored and docker-ignored.</li><li>No secrets in client bundles (scanned).</li><li>No source maps shipped.</li><li>Error monitoring scrubs cookies, bodies, query strings and auth headers.</li></ul> | `e2e/security.test.mjs`, `monitoring.test.js` |
| **Transport / headers** | <ul><li>Caddy automatic HTTPS (TLS 1.2+), HSTS one year with subdomains.</li><li>`nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.</li><li>COOP/CORP on the API.</li><li>`/admin` is `noindex`, `X-Frame-Options: DENY` and `frame-ancestors 'none'`; office IPs can optionally be allow-listed in the Caddyfile.</li></ul> | `e2e/security.test.mjs`, `security.test.js` |
| **Containers** | <ul><li>Non-root `node` user.</li><li>Read-only root filesystem.</li><li>`cap_drop: ALL`, `no-new-privileges`.</li><li>Only Caddy publishes ports.</li><li>Health checks.</li></ul> | Deployment rehearsal |

## 2b. Phase 8 review of new code
| Change | Risk considered | Control |
|---|---|---|
| Move to one Next.js app (no Express, helmet, cors, multer, express-rate-limit, cookie-parser) | Losing a control that a removed package provided | <ul><li>Native replacements in `src/server/http/middleware.js`: CORS with server-side rejection, the same security-header set helmet sent, fixed-window rate limiting with IETF `RateLimit` headers, in-memory multipart parsing with the same limits and errors.</li><li>The kernel enforces the 1 MB JSON limit, `trust proxy` = 1 hop (Caddy), raw bodies only for webhooks.</li><li>All 198 API security/OWASP tests run unchanged against the new kernel and pass.</li></ul> |
| Page HTML caching removed | — (risk reduced) | Pages are rendered per request with their own nonce and sent `private, no-store`; no response is ever reused for another visitor. |
| CMS on the website origin (was a subdomain) | Cookie scope, clickjacking, indexing | <ul><li>Refresh cookie `Path=/api/auth`, httpOnly, SameSite=Strict, Secure.</li><li>Admin pages: `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Robots-Tag: noindex` (e2e verified).</li><li>CSRF Origin allow-list = the site origin.</li></ul> |
| Seed clean-up of missing media | Data loss | <ul><li>Only removes references to media ids that don't exist, and logs each one.</li><li>`check:integrity` verifies afterwards.</li></ul> |
| Admin CSS (`.overflow-x-auto` positioned) | None (layout only) | — |

## 3. Pre-go-live security checklist (operations)

- [ ] Generate unique `JWT_SECRET`, `REVALIDATE_SECRET` and `PAYMENT_WEBHOOK_SECRET` for production with `openssl rand -base64 48`. Never reuse the staging values.
- [ ] Set `env/*.env` to `chmod 600` and owned by the deploy user. Keep a copy only in the password manager.
- [ ] MongoDB: use Atlas with an IP access list containing only the server, the TLS-enforced default, a dedicated `aioeh` user with readWrite on `aioeh`, and a separate backup user. Or self-host with `--auth` and the generated app user.
- [ ] Set up an SMTP account with SPF, DKIM and DMARC for the sending domain. Send a password reset as a test.
- [ ] Create a Cloudflare Turnstile site and set `TURNSTILE_SECRET`, plus the site key in CMS → Settings.
- [ ] Turn on `PASSWORD_BREACH_CHECK=true`.
- [ ] Change the first Super Admin's password after the first sign-in and remove `ADMIN_PASSWORD` from `app.env`. Every staff member gets their own account with the lowest role that works.
- [ ] Consider an office-IP allow-list on the admin domain (Caddyfile).
- [ ] Set `SENTRY_DSN`, or accept log-only monitoring. Configure an uptime monitor on `https://www…/healthz` and `https://admin…/healthz`.
- [ ] Payments: leave `PAYMENT_PROVIDER=none` until the client's provider is confirmed and the integration is approved (docs/PAYMENTS.md).
- [ ] Enable GitHub branch protection on `main` with required CI checks, and add a reviewer requirement to the `production` environment.
- [ ] Enable Dependabot / `npm audit` alerts. Patch high or critical issues within 7 days.
- [ ] Backups: run the restore drill once on the production backup bucket (docs/BACKUP-RESTORE.md).
- [ ] Review quarterly: user list, roles, the audit log's security events and `npm audit`.

## 4. Residual risks (accepted or outside the code)

- **Single host.** The Compose stack is one server. An outage of that server takes the site down until it is restored, which takes about 30 minutes from backups (docs/BACKUP-RESTORE.md). The managed-platform option in DEPLOYMENT.md removes this.
- **Rate limits are per process.** They are held in memory, which is correct for one API instance. Running several API replicas needs a shared store (Redis) for limits.
- **Inline `style` attributes remain allowed** (`style-src 'unsafe-inline'`) because the CMS sets focal points and background colours inline. This has low impact because scripts are nonce-locked.
- **Admin access tokens live in memory.** This is deliberate: an XSS in the admin could act during the session but cannot steal a long-lived credential, since the refresh cookie is httpOnly.
- **Third-party tags** (Google Tag Manager) inherit script trust through `'strict-dynamic'` once consent is given. Only add tags from trusted vendors in GTM.
