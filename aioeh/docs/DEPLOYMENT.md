# Deployment guide

## Architecture
```
                       DNS (marqueehire.ie zone)
                 www.marqueehire.ie  (apex → 301 → www)
                           │
                 ┌─────────▼─────────────────────┐   one Linux VM (Docker)
                 │ Caddy  :80/:443  auto-HTTPS   │   only Caddy publishes ports
                 └─────────┬─────────────────────┘
                           │ reverse_proxy app:3000
                 ┌─────────▼─────────────────────┐
                 │ app — one Next.js process     │──▶ MongoDB Atlas (eu-west-1, TLS)
                 │  /            website (SSR)   │      or mongo container (profile)
                 │  /admin       CMS             │──▶ Cloudinary (media CDN) or media volume
                 │  /api, /api/v1/public  API    │──▶ SMTP provider (email)
                 │  /media, /healthz, sitemap    │──▶ Sentry (errors, optional)
                 └───────────────────────────────┘
                 backup container (nightly) ──▶ off-site S3-compatible bucket
```
- **One application, one image:** `Dockerfile` builds the Next.js app (`next build`, `output: 'standalone'`) into the image `aioeh`. The same process renders the website (every page arrives as complete HTML with a per-request CSP nonce), serves the CMS at `/admin`, and runs the content API, management API, webhooks and media delivery.
- It is stateless apart from the media volume, which holds the migrated media and, when `MEDIA_PROVIDER=local`, new uploads.
- It runs as the non-root `node` user with a read-only filesystem, `no-new-privileges`, all capabilities dropped and a health check at `/healthz`. The image is ~430 MB.
- The seed and integrity scripts ship in the image: `docker compose run --rm app node src/server/seed.js` and `… node scripts/check-integrity.js`.

Tested: the whole stack was built and run with Docker in a staging rehearsal. That covered TLS, one-hop redirects, the self-hosted database, a backup, a restore drill, two deploys, an automatic rollback of a broken release and a manual rollback (QA-REPORT.md).

### Hosting recommendation
One VM, for example a Hetzner CX32, DigitalOcean 4 GB or AWS Lightsail 4 GB, in an EU region, plus MongoDB Atlas M10 and Cloudinary. This costs roughly €60–€90 a month. Staging can be a smaller VM (2 GB) with an Atlas M0 or the self-hosted database.

If the client prefers a managed platform (Render, Railway or Fly.io), the same image runs unchanged as one "web service" on port 3000: keep the environment variables and drop Caddy, because the platform provides TLS. Mount persistent storage at `/app/storage/media` or use Cloudinary.

## Domain and DNS
At the DNS provider for `marqueehire.ie` (currently managed with the WordPress host):

| Record | Name | Value | Notes |
|---|---|---|---|
| A | `@` | server IPv4 | Apex: Caddy 301s it to www in one hop |
| A | `www` | server IPv4 | Canonical website host (matches the current site) |
| A | `staging` | staging server IPv4 | |
| AAAA | (same names) | server IPv6 | If the server has one |
| CAA | `@` | `0 issue "letsencrypt.org"` | Optional hardening |
| TXT | `@` | SPF for the email provider | e.g. `v=spf1 include:spf.protection.outlook.com -all` |
| CNAME/TXT | per provider | DKIM keys | From the email provider |
| TXT | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:…` | |
| TXT | `@` | `google-site-verification=…` | **Keep** the existing Search Console record |

**Switch-over:** lower the TTL to 300 seconds 48 hours before launch, then change the `@` and `www` A records on launch day (SEO checklist: docs/seo/SEO-MIGRATION-REPORT.md §6). **Do not touch MX records**, because email is unaffected.

## SSL
Caddy obtains and renews Let's Encrypt (fallback ZeroSSL) certificates automatically as soon as DNS points at the server and ports 80 and 443 are open. HTTP/2 and HTTP/3 are enabled. HSTS is one year with subdomains, sent by the app. Certificates are stored on the `caddy-data` volume. No action is needed to renew them; expiry notices go to `ACME_EMAIL`.

Every non-canonical form redirects in **one** 301 to `https://www.marqueehire.ie/…`: `http://marqueehire.ie`, `https://marqueehire.ie` and `http://www…`.

## First-time server setup
1. Create a VM (Ubuntu 24.04 LTS).
   - Create a deploy user with SSH keys only, and disable password login.
   - Turn on unattended security updates.
   - Firewall (`ufw`): allow 22 (ideally from the office IP), 80 and 443.
2. Install Docker Engine and the Compose plugin (docs.docker.com/engine/install/ubuntu).
3. Clone the repository on the server, and log in to the registry (`docker login ghcr.io` with a read-only token).
4. Create the configuration:
   ```bash
   cd aioeh/deploy && for f in app backup; do cp env/$f.env.example env/$f.env; done && chmod 600 env/*.env
   ```
   Fill every `CHANGE_ME` (ENVIRONMENT.md). Create `deploy/.deploy.vars` containing:
   ```bash
   export REGISTRY=ghcr.io/<owner> DOMAIN=www.marqueehire.ie APEX_DOMAIN=marqueehire.ie ACME_EMAIL=ops@… COMPOSE_PROFILES=backup
   ```
5. Database: create the Atlas cluster and users (DATABASE.md).
6. Media: the 379 migrated files are local media records, so they always live on the `media` volume, whichever provider is set. Copy them in once:
   ```bash
   docker run --rm -v aioeh_media:/dst -v $PWD/media:/src:ro alpine sh -c 'cp -a /src/. /dst && chown -R 1000:1000 /dst'
   ```
   `$PWD/media` is the output of `npm run migrate:media`, run on a workstation. With `MEDIA_PROVIDER=cloudinary` (set `CLOUDINARY_URL`), **new** uploads go to Cloudinary, which provides on-the-fly formats and a CDN. Each media record keeps its own provider, so both kinds work side by side, and the volume must still be backed up (the backup container does this).
7. First deploy, with the seed step:
   ```bash
   ./scripts/deploy.sh 1.0.0 --seed
   ```
   Sign in at `https://www.marqueehire.ie/admin/`, change the Super Admin password, and remove `ADMIN_PASSWORD` from `app.env`. To restrict the CMS to the office network, uncomment the `@blockedCms` block in `deploy/Caddyfile`.

Staging is the same procedure on the staging VM, with the values from `env/staging.overrides.example` (noindex, basic auth, sandbox payments, outbox email).

## Releases (CI/CD)
- **Every push or PR** runs `.github/workflows/ci.yml`: npm audit, API/shared/component tests, the Next.js build, seed + integrity check, the full e2e suite in Chromium, Firefox and WebKit against a real MongoDB, SEO validation and the URL map.
- **Push to `main`** runs `.github/workflows/release.yml`: it builds and pushes `ghcr.io/<owner>/aioeh:sha-<commit>`, then deploys to **staging** over SSH with `deploy.sh`.
- **Tag `v1.2.3`** builds `:1.2.3` and deploys to **production** after a required reviewer approves the `production` environment in GitHub.
- **Secrets per GitHub environment:** `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`. Application secrets never leave the servers.

`deploy/scripts/deploy.sh <tag>` on the server runs these steps:
1. pre-deploy database backup (it aborts if the backup fails);
2. pull the image;
3. optional `--seed` upgrade step;
4. `docker compose up --wait` (health checks);
5. smoke tests: wait for `/healthz`, then home, contact, product hire, sitemap, robots, `/admin/login/`, the payments config API, and a legacy URL that must 301 in one hop. After restores and imports also run `docker compose run --rm app node scripts/check-integrity.js`.

**If anything fails, it rolls back automatically** to the previous version and exits with an error.

## Rollback strategy
| Situation | Action | Time |
|---|---|---|
| Bad release, caught by health or smoke checks | Automatic. `deploy.sh` restarts the previous tag. | ~1 min |
| Bad release noticed later | Run `./scripts/deploy.sh rollback` on the server, or re-run the Release workflow with the previous version | ~1–2 min |
| Release damaged data | Roll back the code as above, then restore the pre-deploy backup taken by that deploy (BACKUP-RESTORE.md). With Atlas, use a point-in-time restore to a minute before the deploy. | 10–30 min |
| Server lost | New VM → steps 1–4 above → `deploy.sh <last good tag>` → restore media if local (BACKUP-RESTORE.md) → DNS if the IP changed | ~30–60 min |

Images are immutable and tagged per release, and `deploy/.versions` records the deploy history. Schema changes are additive, so the previous version always runs against the newer database.

## Logging
- **Application logs:**
  - the app logs structured JSON (pino) to stdout for every API request: request id, method, masked URL, status and duration; secrets and tokens are redacted;
  - page-rendering errors are logged by Next.js to the same stream;
  - Caddy writes JSON access logs.
- **Storage:** Docker `json-file` with rotation (20 MB × 10 files per service). Read them with `docker compose -f deploy/compose.yml logs -f app`.
- **Shipping (optional):** to keep logs off the server, set the Docker log driver to a hosted service (Better Stack, Grafana Loki, Datadog) or run its agent.
- **Business and security events** (sign-ins, lockouts, permission denials, exports, rate limits) are also stored in the **CMS audit log** (Security events filter).

## Error monitoring and uptime
- Set `SENTRY_DSN` (Sentry, or self-hosted GlitchTip, which is Sentry-compatible) in `app.env`. Server errors from the API and page rendering are reported with release and environment tags. Cookies, bodies, query strings, auth headers and payment tokens are stripped before sending.
- Uptime: monitor `https://www.marqueehire.ie/healthz` every minute (UptimeRobot, Better Stack or similar), and alert the office by email or SMS.
- Backups: set `BACKUP_HEARTBEAT_URL` (healthchecks.io) to get an alert if a nightly backup does not run.
- Search: Google Search Console alerts, plus the CMS 404 monitor (SEO report §6).

## Performance configuration
- **Images:** responsive WebP with `srcset`, lazy-loaded below the fold, and the LCP image preloaded with `fetchpriority=high`. Images are served with a 30-day cache. Local media is resized on the fly (`/media/…?w=`, cached on the `app-cache` volume), and new uploads use Cloudinary transformations when Cloudinary is enabled.
- **Caching:**
  - pages are rendered on every request (each response needs its own CSP nonce, and CMS edits must show immediately). Server rendering calls the API in-process, and API responses are cached in memory for 60 seconds and cleared on every publish;
  - hashed JS and CSS (`/_next/static`) are immutable for 1 year;
  - HTML is sent `private, no-store`, so shared caches and CDNs never serve one visitor's nonce to another.
- **Measured** on the rehearsal hardware (QA-REPORT.md): homepage ≈44 req/s (p50 435 ms with 20 concurrent clients), product page ≈76 req/s (p50 251 ms), website product API ≈220 req/s (p50 88 ms) on 4 vCPUs. That is far above the site's real traffic (a few thousand visits a day), but lower than the previous two-service build, which reused rendered HTML for 30 seconds (835 req/s on the homepage). The trade-off was made for the stricter per-request CSP and instant publishing. If traffic ever needs it, scale vertically (more vCPUs) or put a CDN in front for static assets and media.
- **Optional CDN:** cache `/_next/static/*` and `/media/*` only (Cloudflare proxied, **Full (strict)** TLS, `trusted_proxies` in the Caddyfile set to Cloudflare's ranges). Don't cache HTML.
- **Compression:** gzip and zstd at Caddy.
