#!/usr/bin/env node
/**
 * Old → new URL mapping + redirect validation against the NEW site.
 *
 *   node tooling/seo/build-map.mjs [--audit docs/seo/audit/audit.json] [--plan docs/plan/url-inventory-and-redirect-map.csv]
 *        [--new http://localhost:3000] [--gsc gsc-pages.csv] [--backlinks backlinks.csv] [--out docs/seo]
 *
 * Every old URL is requested on the new site (redirects followed hop by hop, never assumed) and classified:
 *   Keep URL (200 at the same address) · 301 redirect (target, hops, target status) · 410 Gone · NOT MAPPED (404)
 * and checked for: chains, loops, non-301 permanent moves, targets that are not 200, "soft" homepage redirects,
 * live WordPress pages that would be lost, disagreement with the approved Phase 1 plan.
 * SEO priority uses page type + internal inlinks + sitemap presence, and Search Console clicks/impressions and
 * backlink counts when those exports are supplied (the crawl alone cannot see external signals).
 * Outputs: <out>/url-map.csv (deliverable), <out>/url-map-issues.json, <out>/url-map-summary.json. Exit code 1 if blocking issues.
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const AUDIT = arg('audit', 'docs/seo/audit/audit.json');
const PLAN = arg('plan', 'docs/plan/url-inventory-and-redirect-map.csv');
const NEW = arg('new', 'http://localhost:3000').replace(/\/$/, '');
const OUT = arg('out', 'docs/seo');
const OLD_ORIGIN = 'https://www.marqueehire.ie';

// ---------------------------------------------------------------- CSV helpers
function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])));
}
const csvOut = (rows) => rows.map((r) => r.map((v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';
const pathOf = (u) => { try { const x = new URL(u, OLD_ORIGIN); return x.pathname + x.search; } catch { return null; } };

// ---------------------------------------------------------------- inputs
const audit = JSON.parse(fs.readFileSync(AUDIT, 'utf8'));
const plan = fs.existsSync(PLAN) ? parseCsv(fs.readFileSync(PLAN, 'utf8')) : [];
const planByPath = new Map(plan.filter((r) => (r.old_url || '').trim()).map((r) => [pathOf(r.old_url), r]));
const metric = (file, keys) => {
  const m = new Map();
  if (!file || !fs.existsSync(file)) return m;
  for (const r of parseCsv(fs.readFileSync(file, 'utf8'))) {
    const url = Object.values(r).find((v) => /^https?:\/\/(www\.)?marqueehire\.ie/.test(v || ''));
    if (!url) continue;
    const val = keys.map((k) => Number(String(Object.entries(r).find(([h]) => h.toLowerCase().includes(k))?.[1] || '0').replace(/[^\d.]/g, '')) || 0);
    m.set(pathOf(url), val);
  }
  return m;
};
const gsc = metric(arg('gsc'), ['click', 'impression']);
const backlinks = metric(arg('backlinks'), ['backlink', 'links', 'referring']);

/** Old URLs that exist (or existed) and need a decision. System URLs are listed but never "mapped". */
const SYSTEM = /^\/(wp-login\.php|wp-admin|xmlrpc\.php|wp-json|comments\/feed)|[?&](s|preview|action)=/;
const entries = new Map();
for (const p of audit.pages) {
  const probeOnly = p.sources.every((s) => s === 'pattern-probe');
  if (probeOnly && [404, 403, 0].includes(p.status)) continue; // a guessed URL that never existed
  entries.set(pathOf(p.url), { old: p });
}
for (const r of plan) { if (!(r.old_url || '').trim()) continue; const k = pathOf(r.old_url); if (k && !entries.has(k)) entries.set(k, { old: null }); }

// ---------------------------------------------------------------- probe the new site
async function follow(p) {
  const hops = [];
  let url = NEW + p;
  for (let i = 0; i < 6; i++) {
    let r;
    try { r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'seo-migration-validator' } }); } catch (e) { return { hops, status: 0, error: e.message, final: url }; }
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) {
      const next = new URL(loc, url);
      hops.push({ status: r.status, to: next.origin === NEW ? next.pathname + next.search : next.toString() });
      if (hops.slice(0, -1).some((h) => h.to === hops.at(-1).to)) return { hops, status: r.status, loop: true, final: next.toString() };
      url = next.toString();
      continue;
    }
    const html = (r.headers.get('content-type') || '').includes('html') && r.status === 200 ? await r.text() : (await r.arrayBuffer(), '');
    const pick = (re) => html.match(re)?.[1]?.replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"') || null;
    return {
      hops, status: r.status, final: url,
      title: pick(/<title[^>]*>([^<]*)<\/title>/i), canonical: pick(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i) || pick(/<link[^>]+href="([^"]+)"[^>]+rel="canonical"/i),
      robots: pick(/<meta[^>]+name="robots"[^>]+content="([^"]+)"/i), description: pick(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i), h1: (html.match(/<h1[\s>]/gi) || []).length,
    };
  }
  return { hops, status: 0, error: 'too many redirects', final: url };
}

function priority(type, old, p) {
  const [clicks = 0, impressions = 0] = gsc.get(p) || [];
  const links = backlinks.get(p)?.[0] || 0;
  if (clicks >= 20 || links >= 5) return 'P1 – critical';
  if (['homepage'].includes(type) || /^\/(marquee-hire|product-hire|contact-us|receive-an-estimate|about-us|long-term-hire|pay-online|online-payments|payment_form)\//.test(p) && type === 'page') return 'P1 – critical';
  if (['product category', 'page'].includes(type) || clicks > 0 || links > 0 || (old?.inlinks || 0) >= 20) return 'P2 – high';
  if (['product', 'blog post', 'gallery', 'shop archive', 'blog index', 'gallery archive'].includes(type) || impressions > 0) return 'P3 – medium';
  return 'P4 – low';
}

const ACTION_NOTE = {
  'testimonial': 'Individual testimonial pages are consolidated into /testimonials/ (thin pages)',
  'blog tag': 'Tag archives were thin duplicates of /news/',
  'blog category': 'Blog categories consolidated into /news/',
  'author archive': 'Author archives duplicate /news/',
  'date archive': 'Date archives duplicate /news/',
  'blog index (paginated)': 'Pagination is rebuilt with ?page=; old /page/N/ goes to the listing',
  'testimonial archive': 'Consolidated into /testimonials/',
  'banner (internal CPT)': 'Internal slider post leaked into the sitemap — not a real page',
  'payment form': 'Replaced by /pay-online/ (existing form kept available until the new provider is approved)',
};

async function main() {
  const rows = [];
  const issues = [];
  const list = [...entries.entries()].sort(([a], [b]) => a.localeCompare(b));
  let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < list.length) {
      const [p, e] = list[i++];
      const o = e.old;
      const planRow = planByPath.get(p);
      const type = o?.type || planRow?.source_type || 'unknown';
      const oldStatus = o ? (o.redirectChain?.length ? `${o.status} → ${pathOf(o.finalUrl)}` : String(o.status)) : planRow?.http_status || '';
      const system = SYSTEM.test(p);
      const r = await follow(p);
      const target = r.hops.length ? r.hops.at(-1).to : p;
      let action; let redirect;
      if (r.loop) { action = 'ERROR – redirect loop'; redirect = r.hops.map((h) => h.to).join(' → '); }
      else if (!r.hops.length && r.status === 200) { action = 'Keep URL'; redirect = 'None (200)'; }
      else if (r.hops.length && r.status === 200) { action = '301 redirect'; redirect = `${r.hops.map((h) => h.status).join('+')} → ${target}`; }
      else if (r.status === 410 || (r.hops.length && r.status === 410)) { action = '410 Gone'; redirect = '410'; }
      else if (r.status === 404) { action = system ? 'Not migrated (system URL)' : 'NOT MAPPED – 404'; redirect = 'None (404)'; }
      else { action = `Check – ${r.status}`; redirect = r.hops.map((h) => `${h.status} ${h.to}`).join(' → ') || String(r.status); }
      if (system && action !== 'NOT MAPPED – 404') action = action.startsWith('ERROR') ? action : `Not migrated (system URL) – ${action}`;
      const prio = system ? 'n/a' : priority(type, o, p);
      const [clicks, impressions] = gsc.get(p) || [];
      const finding = [];
      const wasLive = o && o.finalStatus === 200;
      if (r.hops.length > 1) finding.push(`redirect chain (${r.hops.length} hops)`);
      if (r.hops.some((h) => h.status !== 301)) finding.push(`non-301 redirect (${r.hops.map((h) => h.status).join(',')})`);
      if (r.loop) finding.push('redirect loop');
      if (r.hops.length && r.status !== 200 && r.status !== 410) finding.push(`target returns ${r.status}`);
      if (r.hops.length && target === '/' && !['homepage'].includes(type) && !system && !/^\/(index\.php|home\/|\?)/.test(p) && !/^\/(page\/\d+\/|banner\/)/.test(p)) finding.push('redirects to the homepage');
      if (wasLive && !system && ['NOT MAPPED – 404'].includes(action)) finding.push('live page lost (404)');
      if (wasLive && action === '410 Gone' && !['banner (internal CPT)'].includes(type)) finding.push('live page removed (410) — confirm intentional');
      if (action === 'Keep URL' && r.canonical && pathOf(r.canonical) !== p.split('?')[0]) finding.push(`canonical points elsewhere (${pathOf(r.canonical)})`);
      if (action === 'Keep URL' && !r.title && !/\.(xml|txt)$/.test(p)) finding.push('no <title>');
      if (action === 'Keep URL' && /noindex/i.test(r.robots || '') && !/noindex/i.test(o?.robotsMeta || '')) finding.push('now noindex (was indexable)');
      const planNew = planRow?.new_url && !/^(—|-)?$/.test(planRow.new_url) ? planRow.new_url : null;
      const actualNew = action === 'Keep URL' ? p : action === '301 redirect' ? target : null;
      if (planNew && actualNew && !system && pathOf(planNew) !== actualNew && !(planRow.action || '').startsWith('410')) finding.push(`differs from Phase 1 plan (${planNew})`);
      // Decisions approved during the migration (documented in docs/seo/SEO-MIGRATION-REPORT.md) are recorded as notes, not review items
      const ACCEPTED = { '/test-page/': /live page removed/, '/my-account/': /differs from Phase 1 plan/ };
      for (const [k, re] of Object.entries(ACCEPTED)) if (p === k) for (let j = finding.length - 1; j >= 0; j--) if (re.test(finding[j])) finding.splice(j, 1);
      const blocking = finding.some((f) => /chain|loop|non-301|target returns|live page lost|homepage/.test(f));
      if (finding.length) issues.push({ old: OLD_ORIGIN + p, type, action, redirect, findings: finding, blocking, priority: prio });
      rows.push({
        old: OLD_ORIGIN + p, newUrl: actualNew ? `${OLD_ORIGIN}${actualNew}` : action === '410 Gone' ? '(410 Gone)' : '', type, action, redirect, priority: prio, oldStatus,
        oldTitle: o?.title || planRow?.title || '', newTitle: r.title || '', oldCanonical: o?.canonical || '', newCanonical: r.canonical || '', oldH1: (o?.h1 || []).join(' | '),
        inSitemap: o?.inSitemap || '', inlinks: o?.inlinks ?? '', clicks: clicks ?? '', impressions: impressions ?? '', backlinks: backlinks.get(p)?.[0] ?? '',
        note: ACTION_NOTE[type] && action !== 'Keep URL' ? ACTION_NOTE[type] : planRow?.notes || '', findings: finding.join('; '), status: blocking ? 'FAIL' : finding.length ? 'REVIEW' : 'PASS',
      });
    }
  }));
  rows.sort((a, b) => a.priority.localeCompare(b.priority) || a.old.localeCompare(b.old));
  const head = ['existing_url', 'new_url', 'page_type', 'migration_action', 'redirect_requirement', 'seo_priority', 'old_status', 'old_title', 'new_title', 'old_canonical', 'new_canonical', 'old_h1', 'in_old_sitemap', 'internal_inlinks', 'gsc_clicks', 'gsc_impressions', 'backlinks', 'notes', 'validation_findings', 'validation'];
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'url-map.csv'), csvOut([head, ...rows.map((r) => [r.old, r.newUrl, r.type, r.action, r.redirect, r.priority, r.oldStatus, r.oldTitle, r.newTitle, r.oldCanonical, r.newCanonical, r.oldH1, r.inSitemap, r.inlinks, r.clicks, r.impressions, r.backlinks, r.note, r.findings, r.status])]));
  const count = (f) => rows.reduce((a, r) => ((a[f(r)] = (a[f(r)] || 0) + 1), a), {});
  const summary = {
    generatedAt: new Date().toISOString(), newSite: NEW, urls: rows.length, byAction: count((r) => r.action.replace(/ – .*/, '')), byPriority: count((r) => r.priority), byValidation: count((r) => r.status),
    blocking: issues.filter((x) => x.blocking).length, review: issues.filter((x) => !x.blocking).length, gscRows: gsc.size, backlinkRows: backlinks.size,
  };
  fs.writeFileSync(path.join(OUT, 'url-map-issues.json'), JSON.stringify(issues, null, 1));
  fs.writeFileSync(path.join(OUT, 'url-map-summary.json'), JSON.stringify(summary, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  for (const x of issues.filter((y) => y.blocking)) console.log('BLOCKING', x.old, '|', x.action, x.redirect, '|', x.findings.join('; '));
  process.exitCode = summary.blocking ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exit(2); });
