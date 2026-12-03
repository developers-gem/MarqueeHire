# Installation guide (local development)

The project is one Next.js application: website, CMS admin and API run together on one port.

## Requirements
- **Node.js 22** (22.12 or newer) with the npm it ships.
- **MongoDB 7 or 8**: a local `mongod`, Docker (`docker run -d -p 27017:27017 mongo:8.0`) or a free Atlas cluster.
- Git, and Python 3 for the WordPress migration scripts only.
- Optional: Docker 24+ to run the production stack locally (DEPLOYMENT.md). Playwright downloads its own browsers for the e2e tests: `npx playwright install chromium firefox webkit`.

## 1. Get the code and install
```bash
git clone <repository-url> aioeh && cd aioeh
```
```bash
npm install
```

## 2. Configure
```bash
cp .env.example .env
```
Edit `.env`:
- `MONGODB_URI`. The default is the local `mongodb://127.0.0.1:27017/aioeh`.
- `JWT_SECRET` and `REVALIDATE_SECRET`: any 32+ character strings locally. Generate them with `openssl rand -base64 48`.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the first Super Admin. The password must be at least 12 characters and not a common or company-based password. Leave it empty to have one generated and printed once.

Every variable is explained in [ENVIRONMENT.md](ENVIRONMENT.md).

## 3. Load content and create the first admin
```bash
npm run seed
```
This imports the migrated website content (pages, products, posts, galleries, testimonials, redirects and settings) and creates the Super Admin. It is safe to run again: it adds what is missing and never overwrites CMS edits or users. `npm run seed -- --reset` re-imports content collections and never touches users.

Migrated photographs (~55 MB) are not in git. Download them once from the current site:
```bash
npm run migrate:media
```

## 4. Run
```bash
npm run dev
```

| URL | What |
|---|---|
| http://localhost:3000 | Website |
| http://localhost:3000/admin/ | CMS admin |
| http://localhost:3000/api/docs | API reference (HTML) |

To run the production build locally:
```bash
npm run build
```
```bash
npm start
```

## 5. Test
```bash
npm test
```
This runs the API (198), shared (12) and component (26) tests. No database is needed; a throwaway MongoDB is started.

With the production build running:
```bash
BASE_URL=http://localhost:3000 ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run test:e2e
```

```bash
npm run seo:validate
```

```bash
npm run seo:map
```

See [QA-REPORT.md](QA-REPORT.md) for what each suite covers.

## Troubleshooting
| Symptom | Fix |
|---|---|
| `Invalid environment configuration` at start | The listed variable is missing or malformed. Compare with `.env.example`. |
| `JWT_SECRET must be set in production` | `npm start` runs with `NODE_ENV=production`: set real secrets in `.env`. |
| Every API call returns `503 database_unavailable` | MongoDB isn't reachable at `MONGODB_URI`. Start `mongod` and reload. |
| Admin sign-in says "Request blocked" | `ADMIN_ORIGIN` isn't the origin you opened the site on (e.g. `localhost` vs `127.0.0.1`). |
| Sign-in works on `npm run dev` but not on a local `npm start` | Over plain http set `COOKIE_SECURE=false` (already in `.env.example`). |
| Images missing on the website | Run `npm run migrate:media` (local) or check the media volume or Cloudinary. |
| `npm warn install-scripts … argon2, mongodb-memory-server` | Harmless: argon2 ships prebuilt binaries and the test MongoDB downloads on first use. |
