// @ts-check
/**
 * OpenAPI 3.1 document generated from the route registry (lib/apiRouter.js): every endpoint, its auth requirement,
 * request schemas (Zod → JSON Schema) and documented responses. Served at /api/docs/openapi.json.
 */
import { z } from 'zod';
import { REGISTRY } from '../lib/apiRouter.js';

const toJson = (s) => { try { return z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }); } catch { return { type: 'object' }; } };
const toPath = (p) => p.replace(/:([a-zA-Z]+)/g, '{$1}');

function params(spec, path) {
  const out = [];
  const pSchema = spec.params ? toJson(spec.params) : null;
  for (const m of path.matchAll(/:([a-zA-Z]+)/g)) out.push({ name: m[1], in: 'path', required: true, schema: pSchema?.properties?.[m[1]] || { type: 'string' } });
  if (spec.query) {
    const q = toJson(spec.query);
    for (const [name, schema] of Object.entries(q.properties || {})) out.push({ name, in: 'query', required: false, schema });
  }
  return out;
}

const authText = (auth) => (auth === 'public' ? 'Public (no authentication).' : auth === 'user' ? 'Any signed-in user.' : `Requires permission: ${[].concat(auth).map((p) => `\`${p}\``).join(' + ')}.`);

export function buildOpenApi({ tags = [], serverUrl = '/' } = {}) {
  const paths = {};
  for (const { method, path, tag, spec } of REGISTRY) {
    const op = {
      tags: [tag], summary: spec.summary,
      description: [authText(spec.auth), spec.csrf ? 'Cookie endpoint: send `X-Requested-With: aioeh-admin` (CSRF protection).' : null, spec.description].filter(Boolean).join('\n\n'),
      operationId: `${method}_${path.replace(/^\/api\//, '').replace(/[/:.-]+/g, '_').replace(/_$/, '')}`,
      parameters: params(spec, path),
      security: spec.auth === 'public' ? [] : [{ bearerAuth: [] }],
      'x-permissions': spec.auth === 'public' || spec.auth === 'user' ? [] : [].concat(spec.auth),
      responses: {
        ...Object.fromEntries(Object.entries(spec.responses || { 200: 'OK' }).map(([code, d]) => [code, { description: d }])),
        ...(spec.auth !== 'public' ? { 401: { description: 'Not signed in / token expired' }, ...(spec.auth !== 'user' ? { 403: { description: 'Missing permission' } } : {}) } : {}),
        ...(spec.body || spec.query || spec.params ? { 422: { description: 'Validation error — `error.details[]` lists `{ path, message }`' } } : {}),
        429: { description: 'Rate limited' },
      },
    };
    const body = spec.docBody || spec.body;
    if (body) op.requestBody = { required: true, content: { [spec.consumes || 'application/json']: { schema: toJson(body) } } };
    else if (spec.consumes) op.requestBody = { required: true, content: { [spec.consumes]: { schema: { type: 'object' } } } };
    if (spec.produces) op.responses[200] = { description: 'OK', content: { [spec.produces]: { schema: { type: 'string' } } } };
    (paths[toPath(path)] ||= {})[method] = op;
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'All in One Event Hire — Management API', version: '1.0.0',
      description: [
        'REST API behind the CMS admin. JSON in/out; errors are `{ error: { code, message, details? }, requestId }`.',
        'Authentication: POST /api/auth/login returns a 15-minute access token (send as `Authorization: Bearer …`) and sets an httpOnly, Secure, SameSite=Strict refresh cookie scoped to /api/auth; POST /api/auth/refresh rotates it (reuse revokes the session).',
        'Authorisation: role-based; each endpoint lists the permission it needs (`x-permissions`).',
        'Lists: `page`, `limit` (capped), `sort` (whitelisted field, prefix `-` for descending), `q` (search) and resource-specific filters; responses include `meta { total, page, limit, pages }`.',
        'The website reads published content from the cached delivery API under /api/v1/public (not listed here).',
      ].join('\n\n'),
    },
    servers: [{ url: serverUrl }],
    tags,
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
}

/** Minimal self-hosted docs page (no third-party scripts). */
export const docsHtml = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>API docs — All in One Event Hire</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0;color:#1e1b2e;background:#faf9fc}main{max-width:1000px;margin:auto;padding:24px 16px}h1{font-size:26px}h2{margin-top:32px;border-bottom:1px solid #ddd;padding-bottom:4px}
details{background:#fff;border:1px solid #e4e1ea;border-radius:8px;margin:6px 0}summary{cursor:pointer;padding:8px 12px;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}code{font:13px ui-monospace,monospace}
.m{font:700 12px ui-monospace,monospace;padding:2px 6px;border-radius:4px;color:#fff;min-width:52px;text-align:center}.get{background:#2563eb}.post{background:#16a34a}.put{background:#b45309}.patch{background:#7c3aed}.delete{background:#dc2626}
.a{margin-left:auto;font-size:12px;color:#555}.b{padding:0 12px 12px}pre{background:#1e1b2e;color:#eee;padding:10px;border-radius:6px;overflow:auto;font-size:12px;max-height:360px}</style></head>
<body><main><h1>All in One Event Hire — Management API</h1><p>Machine-readable spec: <a href="/api/docs/openapi.json">openapi.json</a> (OpenAPI 3.1).</p><div id="out">Loading…</div></main>
<script>
fetch('/api/docs/openapi.json').then(r=>r.json()).then(s=>{const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const by={};for(const[p,ops]of Object.entries(s.paths))for(const[m,o]of Object.entries(ops))(by[o.tags[0]]||=[]).push([m,p,o]);
let h='<p>'+esc(s.info.description).replace(/\\n\\n/g,'</p><p>')+'</p>';for(const[t,list]of Object.entries(by)){const tag=(s.tags||[]).find(x=>x.name===t);h+='<h2>'+esc(t)+'</h2>'+(tag?.description?'<p>'+esc(tag.description)+'</p>':'');
for(const[m,p,o]of list){h+='<details><summary><span class="m '+m+'">'+m.toUpperCase()+'</span><code>'+esc(p)+'</code><span>'+esc(o.summary)+'</span><span class="a">'+(o['x-permissions'].join(' + ')||(o.security.length?'signed in':'public'))+'</span></summary><div class="b"><p>'+esc(o.description).replace(/\\n\\n/g,'<br>')+'</p>'
+(o.parameters.length?'<p><b>Parameters:</b> '+o.parameters.map(x=>'<code>'+esc(x.name)+'</code> ('+x.in+')').join(', ')+'</p>':'')+(o.requestBody?'<p><b>Body</b></p><pre>'+esc(JSON.stringify(Object.values(o.requestBody.content)[0].schema,null,2))+'</pre>':'')
+'<p><b>Responses:</b> '+Object.entries(o.responses).map(([c,r])=>c+' '+esc(r.description)).join(' · ')+'</p></div></details>';}}document.getElementById('out').innerHTML=h;});
</script></body></html>`;
