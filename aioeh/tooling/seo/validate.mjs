#!/usr/bin/env node
/**
 * Validates the NEW site's SEO output exactly as a crawler receives it (raw server HTML, no JavaScript executed):
 *   robots.txt → sitemap.xml → every listed URL:
 *     200 with no redirect, unique <title> and meta description, self-referencing absolute canonical,
 *     indexable robots meta, exactly one <h1>, parseable JSON-LD (with @context/@type), Open Graph + Twitter tags,
 *     alt attribute on every <img>, and meaningful server-rendered text (SSR — not an empty JS shell).
 *   Also: noindex pages must not be in the sitemap, the sitemap host must match --base, and robots.txt must list the sitemap.
 *
 *   node tooling/seo/validate.mjs [--base http://localhost:3000] [--max 2000] [--out docs/seo/validation.json] [--min-words 60]
 * Exit code 1 when any ERROR is found (warnings do not fail).
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'htmlparser2';
import * as du from 'domutils';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://localhost:3000').replace(/\/$/, '');
const MAX = Number(arg('max', 2000));
const OUT = arg('out', 'docs/seo/validation.json');
const MIN_WORDS = Number(arg('min-words', 60));
const CONCURRENCY = Number(arg('concurrency', 6));

const get = async (u) => { const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +aioeh-seo-validate)' } }); return { status: r.status, location: r.headers.get('location'), type: r.headers.get('content-type') || '', xrobots: r.headers.get('x-robots-tag'), text: await r.text() }; };
const attr = (el, k) => el?.attribs?.[k];
const findAll = (dom, test) => du.findAll((e) => test(e), dom.children);

function analyse(html) {
  const dom = parseDocument(html);
  const metas = findAll(dom, (e) => e.name === 'meta');
  const meta = (k, v) => metas.find((m) => attr(m, k) === v)?.attribs?.content;
  const links = findAll(dom, (e) => e.name === 'link');
  const title = du.textContent(findAll(dom, (e) => e.name === 'title')[0] || { children: [] }).trim();
  const h1 = findAll(dom, (e) => e.name === 'h1').map((e) => du.textContent(e).replace(/\s+/g, ' ').trim());
  const imgs = findAll(dom, (e) => e.name === 'img');
  const ld = findAll(dom, (e) => e.name === 'script' && attr(e, 'type') === 'application/ld+json').map((e) => du.textContent(e));
  const main = findAll(dom, (e) => e.name === 'main')[0];
  const body = main || findAll(dom, (e) => e.name === 'body')[0];
  // visible text only: drop scripts/styles/noscript
  const strip = (n) => (n.type === 'script' || n.type === 'style' || n.name === 'noscript' ? '' : n.children ? n.children.map(strip).join(' ') : n.data || '');
  const words = body ? strip(body).replace(/\s+/g, ' ').trim().split(' ').filter((w) => /\w/.test(w)).length : 0;
  return {
    title, h1, words, hasMain: Boolean(main),
    description: meta('name', 'description'), robots: meta('name', 'robots') || '',
    canonical: links.find((l) => attr(l, 'rel') === 'canonical')?.attribs?.href,
    og: { title: meta('property', 'og:title'), description: meta('property', 'og:description'), url: meta('property', 'og:url'), image: meta('property', 'og:image'), type: meta('property', 'og:type') },
    twitter: { card: meta('name', 'twitter:card'), title: meta('name', 'twitter:title') },
    imgsMissingAlt: imgs.filter((i) => i.attribs.alt === undefined).map((i) => i.attribs.src),
    jsonLd: ld,
  };
}

async function main() {
  const report = { base: BASE, at: new Date().toISOString(), errors: [], warnings: [], pages: [] };
  const err = (url, msg) => report.errors.push({ url, msg });
  const warn = (url, msg) => report.warnings.push({ url, msg });

  const robots = await get(`${BASE}/robots.txt`);
  if (robots.status !== 200) err('/robots.txt', `status ${robots.status}`);
  const sitemapLine = /^sitemap:\s*(\S+)/im.exec(robots.text)?.[1];
  if (!sitemapLine) err('/robots.txt', 'no Sitemap: line');
  if (/^disallow:\s*\/\s*$/im.test(robots.text)) err('/robots.txt', 'Disallow: / blocks the whole site');
  const sm = await get(`${BASE}/sitemap.xml`);
  if (sm.status !== 200 || !/xml/.test(sm.type)) err('/sitemap.xml', `status ${sm.status} ${sm.type}`);
  let urls = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  // sitemap index support
  if (/<sitemapindex/.test(sm.text)) {
    const subs = urls; urls = [];
    for (const s of subs) { const x = await get(s.replace(/^https?:\/\/[^/]+/, BASE)); urls.push(...[...x.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])); }
  }
  const smHosts = new Set(urls.map((u) => new URL(u).origin));
  if (smHosts.size > 1) err('/sitemap.xml', `mixed hosts: ${[...smHosts].join(', ')}`);
  if (sitemapLine && !sitemapLine.startsWith(BASE)) warn('/robots.txt', `Sitemap line ${sitemapLine} is not on ${BASE} (expected when SITE_URL is the production domain)`);
  if (new Set(urls).size !== urls.length) err('/sitemap.xml', 'duplicate <loc> entries');
  report.sitemapUrls = urls.length;
  const titles = new Map(); const descs = new Map();
  const list = urls.slice(0, MAX);
  let i = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (i < list.length) {
      const loc = list[i++];
      const u = new URL(loc);
      const p = `${u.pathname}${u.search}`;
      const r = await get(`${BASE}${p}`);
      if (r.status !== 200) { err(p, `in sitemap but returns ${r.status}${r.location ? ` → ${r.location}` : ''}`); continue; }
      if (r.xrobots && /noindex/i.test(r.xrobots)) err(p, 'X-Robots-Tag noindex on a sitemap URL');
      const a = analyse(r.text);
      report.pages.push({ path: p, title: a.title, words: a.words, h1: a.h1.length, ld: a.jsonLd.length });
      if (!a.title) err(p, 'missing <title>'); else { if (a.title.length > 70) warn(p, `title ${a.title.length} chars (>70 may truncate)`); titles.set(a.title, [...(titles.get(a.title) || []), p]); }
      if (!a.description) err(p, 'missing meta description'); else { if (a.description.length > 170 || a.description.length < 50) warn(p, `description ${a.description.length} chars`); descs.set(a.description, [...(descs.get(a.description) || []), p]); }
      if (!a.canonical) err(p, 'missing canonical');
      else if (!/^https?:\/\//.test(a.canonical)) err(p, `canonical is not absolute: ${a.canonical}`);
      else if (new URL(a.canonical).pathname + new URL(a.canonical).search !== p) err(p, `canonical points elsewhere: ${a.canonical} (sitemap URLs must be canonical)`);
      if (/noindex/i.test(a.robots)) err(p, 'noindex page listed in the sitemap');
      if (a.h1.length !== 1) (a.h1.length ? warn : err)(p, `${a.h1.length} <h1> elements`);
      if (!a.og.title || !a.og.description || !a.og.url) err(p, 'incomplete Open Graph tags');
      if (!a.og.image) warn(p, 'no og:image');
      if (!a.twitter.card || !a.twitter.title) err(p, 'missing Twitter card tags');
      if (a.imgsMissingAlt.length) err(p, `${a.imgsMissingAlt.length} <img> without alt (decorative images need alt="")`);
      if (a.words < MIN_WORDS) warn(p, `only ${a.words} words of server-rendered text`);
      if (!a.hasMain) warn(p, 'no <main> landmark');
      for (const raw of a.jsonLd) {
        try { const j = JSON.parse(raw); for (const x of [].concat(j['@graph'] || j)) { if (!x['@type']) err(p, 'JSON-LD item without @type'); } if (!j['@context']) err(p, 'JSON-LD without @context'); } catch { err(p, 'JSON-LD does not parse'); }
      }
    }
  }));
  for (const [t, ps] of titles) if (ps.length > 1) err(ps.join(', '), `duplicate title "${t}"`);
  for (const [d, ps] of descs) if (ps.length > 1) warn(ps.join(', '), `duplicate description "${d.slice(0, 60)}…"`);
  report.summary = { checked: report.pages.length, sitemapUrls: urls.length, errors: report.errors.length, warnings: report.warnings.length, withJsonLd: report.pages.filter((x) => x.ld).length, avgWords: Math.round(report.pages.reduce((s, x) => s + x.words, 0) / Math.max(1, report.pages.length)) };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report.summary, null, 1));
  for (const e of report.errors.slice(0, 60)) console.log('ERROR', e.url, '—', e.msg);
  const wc = report.warnings.reduce((a, w) => ((a[w.msg.replace(/\d+/g, 'N')] = (a[w.msg.replace(/\d+/g, 'N')] || 0) + 1), a), {});
  for (const [m, n] of Object.entries(wc)) console.log(`WARN ×${n}`, m);
  process.exitCode = report.errors.length ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exit(2); });
