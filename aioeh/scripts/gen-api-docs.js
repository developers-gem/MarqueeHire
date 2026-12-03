// Generates docs/API.md (and docs/openapi.json) from the route registry — run: npm run docs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV ||= 'development';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { RESOURCES } = await import('../src/server/routes/index.js');
const { buildOpenApi } = await import('../src/server/docs/openapi.js');
const tags = RESOURCES.filter((r, i, a) => a.findIndex((x) => x.tag === r.tag) === i).map((r) => ({ name: r.tag, description: r.description }));
const spec = buildOpenApi({ tags, serverUrl: '/' });

const lines = [
  '# Management API reference', '',
  '_Generated from the route declarations (`src/server/routes/*.routes.js`) by `npm run docs`. Interactive version: `GET /api/docs`; machine-readable: `GET /api/docs/openapi.json` (OpenAPI 3.1, also saved as [openapi.json](openapi.json))._', '',
  ...spec.info.description.split('\n\n').flatMap((p) => [p, '']),
  '## Conventions', '',
  '- **Errors**: `{ "error": { "code", "message", "details": [{ "path", "message" }] }, "requestId" }`. 401 = not signed in / expired, 403 = missing permission (or CSRF/CORS block), 404, 409 = conflict/invalid transition/in use, 413 = too large, 422 = validation, 423 = account locked, 429 = rate limited.',
  '- **Lists**: `page` (1-based), `limit` (capped per resource), `sort` (whitelisted field; prefix `-` for descending), `q` (case-insensitive search), plus the filters listed per endpoint. Response: `{ data: [...], meta: { total, page, limit, pages } }`.',
  '- **Permissions**: `module.action` where action ∈ read / write / publish / delete. Default roles: Super Admin (all), Administrator (all except changing roles), Editor (website content, media, menus, SEO), Content Manager (drafts; publishes blog/galleries/testimonials/FAQs/team/case studies; reads enquiries & customers).',
  '- **Rate limits** (per IP): management API `API_RATE_LIMIT`/min (default 300); sign-in & password reset `AUTH_RATE_LIMIT`/15 min (default 20); public writes (enquiries, forms, basket) 10/min.', '',
  `## Endpoints (${Object.values(spec.paths).reduce((n, o) => n + Object.keys(o).length, 0)})`, '',
];
const byTag = {};
for (const [p, ops] of Object.entries(spec.paths)) for (const [m, o] of Object.entries(ops)) (byTag[o.tags[0]] ||= []).push([m, p, o]);
for (const t of tags) {
  const list = byTag[t.name];
  if (!list) continue;
  lines.push(`### ${t.name}`, '', t.description || '', '', '| Method | Path | Access | Summary |', '|---|---|---|---|');
  for (const [m, p, o] of list) lines.push(`| ${m.toUpperCase()} | \`${p}\` | ${o['x-permissions'].length ? o['x-permissions'].map((x) => `\`${x}\``).join(' + ') : o.security.length ? 'signed in' : '**public**'} | ${o.summary.replace(/\|/g, '\\|')} |`);
  lines.push('');
}
lines.push('## Website delivery API (`/api/v1/public`)', '', 'Read-only, cached JSON the website renders from (published content only; drafts need a signed preview token): `bootstrap`, `pages/by-path`, `categories`, `products`, `posts`, `galleries`, `testimonials`, `team`, `case-studies`, `jobs`, `faqs`, `services`, `forms/:key`, `search`, `sitemap(.xml)`, `robots.txt`, `redirects/*`; writes: `forms/:key/submissions` (creates an Enquiry), `basket/*`, `checkout`, `payments/reference`. Payment webhooks: `POST /api/v1/webhooks/payments/:provider` (signature-verified, raw body).', '');
fs.writeFileSync(path.join(root, 'docs/API.md'), lines.join('\n'));
fs.writeFileSync(path.join(root, 'docs/openapi.json'), JSON.stringify(spec, null, 2));
console.log(`docs/API.md written (${Object.keys(spec.paths).length} paths)`);
process.exit(0);
