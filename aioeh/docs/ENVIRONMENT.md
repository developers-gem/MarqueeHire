# Environment setup

There are three environments. Each has its own database, secrets and domain, and nothing is shared between them. In every environment the project is **one Next.js application** serving the website, the CMS (`/admin`) and the API (`/api`) from one origin.

| | Local development | Staging | Production |
|---|---|---|---|
| Purpose | Building and testing on a laptop | Client review, acceptance testing, rehearsal of every release | The live site |
| Website | http://localhost:3000 | https://staging.marqueehire.ie (password-protected, `noindex`) | https://www.marqueehire.ie |
| CMS | http://localhost:3000/admin | https://staging.marqueehire.ie/admin | https://www.marqueehire.ie/admin |
| Run by | `npm run dev` (or `npm run build && npm start`) | Docker Compose (`deploy/`), deployed automatically from `main` | Docker Compose (`deploy/`), deployed from a version tag after approval |
| Database | Local `mongod` / Docker | Separate Atlas cluster or database (copy of production content, no real customers) | Atlas (M10+ recommended) or self-hosted with backups |
| Payments | `sandbox` (built-in test gateway) | `sandbox` or the provider's test mode | `none` until the provider is approved, then the provider's live mode |
| Email | `outbox` (stored, not sent) | `outbox`, or a test inbox such as Mailtrap | `smtp` (required) |
| Media | Local disk | Local volume | Cloudinary (recommended) or a local volume with backups |
| Config file | `.env` (from `.env.example`) | `deploy/env/app.env` (+ `backup.env`) on the staging server | Same, on the production server |

Templates:
- `.env.example` (local);
- `deploy/env/app.env.example` and `deploy/env/backup.env.example` (production);
- `deploy/env/staging.overrides.example` (what differs on staging).

Real `.env` files are git-ignored and docker-ignored. **Never commit or share them.** Keep them in the password manager.

> In env files, keep comments on **their own line**. Docker Compose reads `KEY=   # note` as the value `# note`.

## Application variables

Validated at start-up (`src/server/config.js`). In production the application **refuses to start** with insecure or missing values: marked ✱ below. (`next build` skips these checks, so images can be built without secrets.)

| Variable | Default | Production | Purpose |
|---|---|---|---|
| `NODE_ENV` | development | `production` | Production safeguards, secure cookies, HSTS. `next start` sets it. |
| `APP_ENV` | = NODE_ENV | `production` / `staging` | Label on logs and error reports |
| `PORT` | 3000 | 3000 | Port the app listens on (the proxy also uses it to reach the API in-process) |
| `SITE_URL` | http://localhost:3000 | `https://www.marqueehire.ie` | Canonical origin: canonical URLs, Open Graph, structured data, sitemap, links in emails |
| `CORS_ORIGINS` | http://localhost:3000 | website origin | Browser origins allowed on the website API (comma-separated) |
| `ADMIN_ORIGIN` | = SITE_URL | `https://www.marqueehire.ie` | Origin of the CMS (CORS + CSRF). The same origin as the site. |
| `ADMIN_URL` | `${ADMIN_ORIGIN}/admin` | `https://www.marqueehire.ie/admin` | Links in password-reset and notification emails |
| `MONGODB_URI` | mongodb://127.0.0.1:27017/aioeh | Atlas `mongodb+srv://…` | See DATABASE.md |
| `JWT_SECRET` ✱ | dev value | 48+ random bytes | Signs access and preview tokens |
| `REVALIDATE_SECRET` ✱ | dev value | random | Authenticates internal traffic reports (redirect hits, 404s) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | first run only | First Super Admin created by `npm run seed`. Remove the password afterwards. |
| `EMAIL_TRANSPORT` ✱ | outbox | `smtp` | Production refuses `outbox` unless `ALLOW_OUTBOX_EMAIL=true` (staging) |
| `SMTP_URL` | — | `smtps://user:pass@host:465` | Any SMTP service. URL-encode the password. |
| `EMAIL_FROM` / `EMAIL_REPLY_TO` | — | e.g. `All in One Event Hire <bookings@marqueehire.ie>` | Sender. The domain needs SPF, DKIM and DMARC. |
| `PAYMENT_PROVIDER` ✱ | none | `none` until the provider is approved | `sandbox` is refused in production unless `PAYMENT_SANDBOX_ALLOWED=true` (staging only) |
| `PAYMENT_WEBHOOK_SECRET` ✱ | — | from the provider | Required (24+ characters) when a provider is enabled in production |
| `SANDBOX_WEBHOOK_URL` | — | staging only | Deliver sandbox webhooks over HTTP |
| `MEDIA_PROVIDER` | local | `cloudinary` recommended | `local` stores on the media volume |
| `CLOUDINARY_URL` | — | `cloudinary://key:secret@cloud` | |
| `MAX_UPLOAD_MB` / `MAX_VIDEO_MB` | 25 / 200 | | Upload limits |
| `TURNSTILE_SECRET` | — | set | Cloudflare Turnstile bot check on website forms. A warning is logged if missing. |
| `COOKIE_SECURE` | true in production | true | Only set false for plain-HTTP local setups (`npm start` on localhost) |
| `PASSWORD_BREACH_CHECK` | false | `true` | Refuse breached passwords (HIBP k-anonymity, outbound HTTPS) |
| `PASSWORD_RESET_MINUTES` | 30 | 30 | Reset-link lifetime |
| `API_RATE_LIMIT` | 300 | 300 | Management API requests per minute **per signed-in user** (per IP when anonymous). Automated e2e runs use 1000. |
| `AUTH_RATE_LIMIT` | 20 | 20 | Sign-in and reset attempts per 15 minutes per IP |
| `PUBLIC_READ_RATE_LIMIT` | 600 | 600 | Website API reads per minute per visitor IP (browser calls only; server rendering calls the API in-process and is not limited) |
| `PUBLIC_WRITE_RATE_LIMIT` | 10 | 10 | Forms, basket, checkout and payments per minute per IP. The local `.env.example` uses 120 for e2e tests. |
| `SITE_NOINDEX` | false | **false** (staging: true) | `X-Robots-Tag: noindex` and `Disallow: /` |
| `BASIC_AUTH` | — | **empty** (staging: `user:password`) | Password-protects the whole site |
| `TRAFFIC_FLUSH_MS` | 60000 | leave | How often batched redirect hits and 404s are written to the database |
| `LOG_LEVEL` | info | info | pino level |
| `SENTRY_DSN` / `SENTRY_TRACES_SAMPLE_RATE` | — / 0 | optional | Error monitoring (personal data scrubbed) |
| `APP_VERSION` | — | set by compose | Release label in error reports |
| `APP_ROOT` / `DATA_DIR` / `STORAGE_DIR` | working directory | leave | Project root / seed data / media + cache locations |

## Compose / host variables (`deploy/`)

| Variable | Example | Purpose |
|---|---|---|
| `AIOEH_VERSION` | `1.4.0` | Image tag to run |
| `REGISTRY` | `ghcr.io/<owner>` | Where the image `aioeh` is pulled from |
| `DOMAIN` / `APEX_DOMAIN` | `www.marqueehire.ie` / `marqueehire.ie` | Caddy sites and certificates |
| `ACME_EMAIL` | ops@… | Let's Encrypt account (expiry notices) |
| `COMPOSE_PROFILES` | `backup` or `selfhosted-db,backup` | Optional services |
| `MONGO_ROOT_PASSWORD` / `MONGO_APP_PASSWORD` | random | Only with the `selfhosted-db` profile |

Put these in `deploy/.deploy.vars` on the server (`chmod 600`). `deploy.sh` loads that file.
