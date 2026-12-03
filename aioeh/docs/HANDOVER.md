# Project handover: All in One Event Hire platform

This is the starting point for a new development team, or for the client. Everything needed to run, change, test, deploy and operate the platform is in this repository. Nothing depends on the original developer's machine or accounts.

## Final deliverables
| | Deliverable | Where |
|---|---|---|
| **A** | Complete source code | This repository: **one Next.js application**. `src/app` (routes: website, `/admin` CMS, `/api`), `src/web` (website UI), `src/admin` (CMS UI), `src/server` (API, models, services), `src/shared` (shared Zod contracts), `src/proxy.js` (redirects, CSP, staging protection), `tests/` (api, shared, components, e2e), `tooling/` (migration + SEO tools), `deploy/` (Docker/Caddy/backups), `.github/workflows/` (CI/CD) |
| **B** | Frontend documentation | [FRONTEND.md](FRONTEND.md) |
| **C** | Backend documentation | [BACKEND.md](BACKEND.md) |
| **D** | MongoDB schema documentation | [MONGODB-SCHEMA.md](MONGODB-SCHEMA.md) (generated from the models), [DATABASE.md](DATABASE.md) (set-up, users, GDPR data) |
| **E** | API documentation | [API.md](API.md) (all 128 paths, generated; also live at `/api/docs` with OpenAPI JSON) |
| **F** | CMS administration manual | [ADMIN.md](ADMIN.md) |
| **G** | SEO migration mapping | [seo/url-map.csv](seo/url-map.csv) (321 URLs) and [seo/SEO-MIGRATION-REPORT.md](seo/SEO-MIGRATION-REPORT.md) (audit, mapping, launch checklist) |
| **H** | Payment integration documentation | [PAYMENTS.md](PAYMENTS.md) (architecture, sandbox, adapter contract for the real provider) and [PAYMENT-INFO-REQUEST.md](PAYMENT-INFO-REQUEST.md) |
| **I** | Security audit report | [SECURITY.md](SECURITY.md) |
| **J** | QA test report | [QA-REPORT.md](QA-REPORT.md) and raw logs in [qa/evidence/](qa/evidence/README.md) |
| **K** | Production deployment guide | [DEPLOYMENT.md](DEPLOYMENT.md), [ENVIRONMENT.md](ENVIRONMENT.md), [BACKUP-RESTORE.md](BACKUP-RESTORE.md), [INSTALLATION.md](INSTALLATION.md) |
| **L** | Final list of pending client approvals | [PENDING-APPROVALS.md](PENDING-APPROVALS.md) |

## Status in one paragraph
The website, CMS, API, database, SEO migration, ordering and deployment tooling are complete and verified:
- 198 API, 26 component and 12 shared tests pass;
- 73 browser end-to-end tests: 69 pass, 0 fail, 4 skipped (Firefox and WebKit, not installed in the build container);
- 0 broken data references, 0 SEO errors, 0 known vulnerabilities;
- production containers built and smoke-tested.

**It is not yet live.** Go-live needs:
- the client's **payment provider** details (online card payment stays on the existing WordPress payment page until then);
- a **privacy policy**;
- **Search Console data**;
- servers, DNS and credentials;
- acceptance testing on staging.

See [PENDING-APPROVALS.md](PENDING-APPROVALS.md). Do not decommission the WordPress site before acceptance.

## First day for a new developer
1. Follow [INSTALLATION.md](INSTALLATION.md): `npx -y npm@11 install` → `.env` files → `npm run seed` → `npm run dev`.
2. Read [FRONTEND.md](FRONTEND.md) and [BACKEND.md](BACKEND.md): structure, request flow, how to add an endpoint, section type or collection.
3. `npm test` and `npm run test:e2e` must stay green. CI enforces them, plus `npm audit`, SEO validation, the URL map and the data integrity check.

## Guard-rails that keep the project maintainable
These are automated and fail CI when broken:
- **Every API route must declare its permission**, or the server refuses to start. A generated test checks 401 and 403 for every route.
- **Every frontend API call must match a real route** (`tests/contract.test.js`).
- **Every data reference must resolve** (`npm run check:integrity`, also run in CI after seeding).
- **Every public page must have complete SEO tags and server-rendered content** (`npm run seo:validate`, `tests/e2e/seo.test.mjs`).
- **Every legacy URL must keep working in one hop** (`npm run seo:map`, `tests/e2e/seo.test.mjs`).
- **Every screen must load without errors and fit on a phone** (`tests/e2e/sweep.test.mjs`, `responsive.test.mjs`).
- **Docs that are generated stay generated:** `npm run docs` and `npm run docs:schema`.

## Accounts the client must own (never a developer's personal account)
Domain/DNS, hosting VM, MongoDB Atlas, GitHub organisation and container registry, SMTP provider, backup bucket, payment provider, Cloudinary (optional), Sentry (optional), Google Search Console/GA4/Tag Manager, Cloudflare Turnstile. Store credentials in the company password manager. Application secrets live only in the servers' `deploy/env/*.env` files.

## Repository state
The code has not yet been committed to a git remote. Create the client's GitHub repository, push this tree, and protect `main` with the CI checks (DEPLOYMENT.md → Releases). The CI and release workflows run from the first push.
