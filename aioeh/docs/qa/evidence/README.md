# Test evidence: final run on the Next.js application (3 December 2026)

Raw outputs from the final verification run of the single Next.js application, captured as produced. They were checked for secrets: no passwords, keys, tokens or admin email addresses appear.

| File | Command | Result |
|---|---|---|
| `01-npm-audit.txt` | `npm audit` | 0 vulnerabilities |
| `02-api-shared-component-tests.log` | `npm test` | API **198/198**, shared **12/12**, components **26/26** |
| `03-build.log` | `npm run build` (`next build`) | Website, CMS and API routes built |
| `04-seed.log` | `npm run seed` (idempotent upgrade) | OK |
| `05-integrity.log` | `npm run check:integrity` | **0 broken references** |
| `06-e2e.log` | `npm run test:e2e` (9 suites, Playwright) against `next start` | **73 tests: 69 pass, 0 fail, 4 skipped** (Firefox and WebKit not installed in this container; CI runs them) |
| `07-seo-validate.log` | `npm run seo:validate` | 219/219 URLs, **0 errors**, 16 editorial warnings |
| `08-seo-url-map.log` | `npm run seo:map -- --new http://localhost:3000` | 321/321 legacy URLs PASS, 0 blocking |
| `09-load-test.txt` | autocannon, 20 connections × 15 s | Homepage ≈44 req/s, product ≈76 req/s, catalogue API ≈220 req/s |
| `10-docker-build.log` | `docker build -t aioeh .` | Image built |
| `11-container-smoke.txt` | The image run read-only as non-root | Health, pages, admin, API, redirects, seed and integrity inside the image |

Re-run everything locally with the commands in [INSTALLATION.md](../../INSTALLATION.md). CI runs the same set on every push (`.github/workflows/ci.yml`).
