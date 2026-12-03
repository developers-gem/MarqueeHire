// Frontend ↔ API contract: every HTTP call written in the website and the admin must match a registered API route.
// Catches renamed/removed endpoints before they reach a browser. Generic collection calls (`${base}/…`) are expanded
// against every collection path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGISTRY } from '../../src/server/lib/apiRouter.js';
import '../../src/server/routes/index.js';
import { COLLECTION_PATHS, COLLECTIONS } from '../../src/server/routes/collections.routes.js';
import { COLLECTION_META } from '#shared/cms';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pub = fs.readFileSync(path.join(root, 'src/server/routes/public.js'), 'utf8');
const routes = [
  ...REGISTRY.map((r) => [r.method.toUpperCase(), r.path]),
  ...[...pub.matchAll(/publicRouter\.(get|post|put|patch|delete)\('([^']+)'/g)].map((m) => [m[1].toUpperCase(), `/api/v1/public${m[2]}`]),
];
const toRe = (p) => new RegExp(`^${p.replace(/:[a-zA-Z]+/g, '[^/]+').replace(/\{[a-zA-Z]+\}/g, '[^/]+')}/?$`);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(d, e.name)] : []));

test('every API call in the website and admin matches a registered route', () => {
  const missing = [];
  let calls = 0;
  for (const [dir, base] of [['src/admin', '/api'], ['src/web', '/api/v1'], ['src/app', '/api/v1']]) {
    for (const f of walk(path.join(root, dir))) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\b(?:api|client|http)\.(get|post|put|patch|delete)\(\s*[`'"]([^`'"]+)[`'"]/g)) {
        calls++;
        const method = m[1].toUpperCase();
        let p = m[2].split('?')[0];
        const generic = /^\$\{(base|COL_PATH\[[a-z]+\])\}/.test(p);
        // the admin only offers reorder for orderable collections and preview for previewable ones
        const applies = ([key, cpath]) => (p.endsWith('/reorder') ? COLLECTION_META[key]?.orderable : p.endsWith('/preview') ? COLLECTIONS[cpath]?.previewType : true);
        const candidates = generic ? Object.entries(COLLECTION_PATHS).filter(applies).map(([, c]) => p.replace(/^\$\{[^}]+\}/, c)) : [p];
        const ok = candidates.every((c) => {
          const full = `${base}${c.replace(/\$\{[^}]+\}/g, 'X')}`;
          return routes.some(([rm, rp]) => rm === method && toRe(rp).test(full));
        });
        if (!ok) missing.push(`${method} ${p} (${path.relative(root, f)})`);
      }
    }
  }
  assert.ok(calls > 100, `only ${calls} calls found — scanner broken?`);
  assert.deepEqual(missing, []);
});
