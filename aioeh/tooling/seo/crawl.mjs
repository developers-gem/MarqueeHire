#!/usr/bin/env node
/**
 * Live-site SEO audit crawler (read-only, polite).
 *
 *   node tooling/seo/crawl.mjs [--base https://www.marqueehire.ie] [--out docs/seo/audit] [--max 2500] [--concurrency 3] [--delay 250]
 *
 * URL sources (a sitemap is never assumed to be complete):
 *   1. every sitemap listed in robots.txt + /wp-sitemap.xml (index → sub-sitemaps) + the legacy /sitemap.xml
 *   2. internal links discovered on every crawled page (breadth-first)
 *   3. the Phase 1 inventory (docs/plan/url-inventory-and-redirect-map.csv)
 *   4. probes for common WordPress/WooCommerce URL patterns (feeds, archives, ?p=, author, pagination, shop…)
 *   5. optional exports supplied by the client: --gsc <Search Console "Pages" CSV> --backlinks <CSV with a URL column>
 *
 * For every URL: status, full redirect chain (followed manually), title, meta description, canonical, robots meta +
 * X-Robots-Tag, heading outline, images + alt text, internal/external links (with anchors), Open Graph/Twitter tags,
 * JSON-LD types, rel prev/next, word count, WordPress page type (from <body> classes) and crawl depth.
 * Outputs (in --out): audit.json, pages.csv, links.csv, images.csv, redirects.csv, summary.json.
 * Nothing is submitted, no forms are posted, robots.txt Disallow rules are respected for discovered links.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'htmlparser2';
import * as DU from 'domutils';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const BASE = new URL(arg('base', 'https://www.marqueehire.ie')).origin;
const HOST = new URL(BASE).host;
const OUT = arg('out', 'docs/seo/audit');
const MAX = Number(arg('max', 2500));
const CONC = Number(arg('concurrency', 3));
const DELAY = Number(arg('delay', 250));
const UA = 'Mozilla/5.0 (compatible; SEO-migration-audit/1.0)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- helpers
const SKIP_EXT = /\.(jpe?g|png|gif|webp|svg|ico|pdf|zip|docx?|xlsx?|mp4|mov|webm|mp3|css|js|woff2?|ttf|eot|xml|txt|xsl)(\?|$)/i;
function normalise(href, from = BASE) {
  try {
    const u = new URL(href, from);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    if (u.host === HOST.replace(/^www\./, '') || u.host === HOST) { u.host = HOST; u.protocol = 'https:'; }
    // drop tracking params; keep functional ones (?p=, ?page_id=, ?s=, ?product_cat=)
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|_ga|mc_)/.test(k) || k === 'add-to-cart') u.searchParams.delete(k);
    return u.toString();
  } catch { return null; }
}
const isInternal = (u) => new URL(u).host === HOST;
const fetchText = async (url) => (await fetch(url, { headers: { 'user-agent': UA } })).text();

let disallow = [];
async function loadRobots() {
  const txt = await fetchText(`${BASE}/robots.txt`);
  const sitemaps = [...txt.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  let applies = false;
  for (const line of txt.split(/\r?\n/)) {
    const [k, ...v] = line.split(':');
    const val = v.join(':').trim();
    if (/^user-agent$/i.test(k.trim())) applies = val === '*';
    else if (applies && /^disallow$/i.test(k.trim()) && val) disallow.push(val);
  }
  return { txt, sitemaps };
}
const robotsBlocked = (u) => {
  const p = new URL(u).pathname + new URL(u).search;
  return disallow.some((d) => (d.includes('*') ? new RegExp(`^${d.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}`).test(p) : p.startsWith(d)));
};

async function readSitemap(url, seen = new Set(), source = url) {
  if (seen.has(url)) return [];
  seen.add(url);
  let xml;
  try { xml = await fetchText(url); } catch { return []; }
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  if (/<sitemapindex/i.test(xml)) return (await Promise.all(locs.map((l) => readSitemap(l, seen, l)))).flat();
  return locs.map((loc) => ({ loc, sitemap: source, lastmod: (xml.split(loc)[1] || '').match(/<lastmod>([^<]+)/)?.[1] }));
}

/** Follow redirects manually so every hop is recorded. */
async function fetchChain(url) {
  const chain = [];
  let cur = url;
  for (let i = 0; i < 10; i++) {
    let r;
    try { r = await fetch(cur, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,*/*' }, signal: AbortSignal.timeout(30_000) }); }
    catch (e) { return { chain, final: cur, status: 0, error: e.message }; }
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) {
      chain.push({ url: cur, status: r.status, location: new URL(loc, cur).toString() });
      cur = new URL(loc, cur).toString();
      if (chain.filter((c) => c.url === cur).length) return { chain, final: cur, status: r.status, loop: true };
      continue;
    }
    const ct = r.headers.get('content-type') || '';
    const body = ct.includes('html') && r.status < 500 ? await r.text() : (await r.arrayBuffer(), '');
    return { chain, final: cur, status: r.status, contentType: ct, xRobots: r.headers.get('x-robots-tag'), lastModified: r.headers.get('last-modified'), body };
  }
  return { chain, final: cur, status: 0, error: 'too many redirects' };
}

const text = (n) => DU.textContent(n).replace(/\s+/g, ' ').trim();
function parsePage(url, html) {
  const doc = parseDocument(html, { decodeEntities: true });
  const all = (pred) => DU.findAll(pred, doc.children);
  const meta = (attr, val) => all((e) => e.name === 'meta' && (e.attribs[attr] || '').toLowerCase() === val).map((e) => e.attribs.content)[0] ?? null;
  const linkRel = (rel) => all((e) => e.name === 'link' && (e.attribs.rel || '').toLowerCase().split(/\s+/).includes(rel)).map((e) => e.attribs.href)[0] ?? null;
  const body = all((e) => e.name === 'body')[0];
  const bodyClass = body?.attribs.class || '';
  const headings = all((e) => /^h[1-6]$/.test(e.name)).map((e) => ({ level: Number(e.name[1]), text: text(e).slice(0, 200) }));
  const images = all((e) => e.name === 'img').map((e) => ({ src: e.attribs.src || e.attribs['data-src'] || e.attribs['data-lazy-src'] || '', alt: e.attribs.alt ?? null })).filter((i) => i.src && !i.src.startsWith('data:'));
  const links = all((e) => e.name === 'a' && e.attribs.href).map((e) => ({ href: normalise(e.attribs.href, url), anchor: text(e).slice(0, 120) || (DU.findOne((x) => x.name === 'img', e.children)?.attribs.alt ? `[img] ${DU.findOne((x) => x.name === 'img', e.children).attribs.alt}` : ''), nofollow: /nofollow/i.test(e.attribs.rel || '') })).filter((l) => l.href);
  const jsonLd = all((e) => e.name === 'script' && e.attribs.type === 'application/ld+json').flatMap((e) => {
    try { const j = JSON.parse(DU.textContent(e)); const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x?.['@graph'] ? flat(x['@graph']) : [x]); return flat(j).map((x) => [].concat(x?.['@type'] || []).join('/')).filter(Boolean); } catch { return ['(invalid JSON-LD)']; }
  });
  const main = all((e) => e.name === 'main' || (e.attribs?.class || '').split(' ').includes('entry-content'))[0] || body;
  const words = main ? text(main).split(' ').filter((w) => /\w/.test(w)).length : 0;
  const cls = new Set(bodyClass.split(/\s+/).filter(Boolean)); // exact class tokens (every page here also has "group-blog")
  const has = (...c) => c.some((x) => cls.has(x));
  const type = (() => {
    if (has('home')) return 'homepage';
    if (has('login')) return 'wp login';
    if (has('error404')) return '404';
    if (has('search', 'search-results', 'search-no-results')) return 'search results';
    if (has('single-product')) return 'product';
    if (has('tax-product_cat')) return 'product category';
    if (has('post-type-archive-product', 'woocommerce-shop')) return 'shop archive';
    if (has('woocommerce-cart', 'woocommerce-checkout', 'woocommerce-account')) return 'shop utility';
    if (has('single-post')) return 'blog post';
    if (has('category')) return 'blog category';
    if (has('tag')) return 'blog tag';
    if (has('author')) return 'author archive';
    if (has('date')) return 'date archive';
    if (has('blog')) return cls.has('paged') ? 'blog index (paginated)' : 'blog index';
    if (has('post-type-archive-gallery')) return 'gallery archive';
    if (has('post-type-archive-testimonial')) return 'testimonial archive';
    if (has('single-gallery')) return 'gallery';
    if (has('single-testimonial')) return 'testimonial';
    if (has('single-banner')) return 'banner (internal CPT)';
    if (has('single-payment_form')) return 'payment form';
    if (has('attachment')) return 'attachment';
    if (has('page')) return 'page';
    if (has('single')) return 'single (other CPT)';
    return 'other';
  })();;
  return {
    type, bodyClass: bodyClass.slice(0, 300), lang: all((e) => e.name === 'html')[0]?.attribs.lang || null,
    title: all((e) => e.name === 'title').map(text)[0] ?? null,
    metaDescription: meta('name', 'description'), robotsMeta: meta('name', 'robots'), canonical: linkRel('canonical'),
    relPrev: linkRel('prev'), relNext: linkRel('next'), hreflang: all((e) => e.name === 'link' && e.attribs.hreflang).map((e) => `${e.attribs.hreflang}:${e.attribs.href}`),
    og: { title: meta('property', 'og:title'), description: meta('property', 'og:description'), image: meta('property', 'og:image'), type: meta('property', 'og:type'), url: meta('property', 'og:url') },
    twitter: { card: meta('name', 'twitter:card'), title: meta('name', 'twitter:title') },
    h1: headings.filter((h) => h.level === 1).map((h) => h.text), headings,
    images, imagesMissingAlt: images.filter((i) => i.alt === null || i.alt.trim() === '').length,
    internalLinks: links.filter((l) => isInternal(l.href)), externalLinks: links.filter((l) => !isInternal(l.href)).length,
    jsonLd, wordCount: words,
  };
}

// ---------------------------------------------------------------- crawl
const pages = new Map(); // url → record
const queue = [];
const sources = new Map(); // url → Set(source)
function enqueue(u, source, depth = 0) {
  const n = normalise(u);
  if (!n || !isInternal(n) || SKIP_EXT.test(new URL(n).pathname) || new URL(n).pathname.startsWith('/wp-content/')) return;
  (sources.get(n) || sources.set(n, new Set()).get(n)).add(source);
  if (pages.has(n) || queue.some((q) => q.url === n)) return;
  if (source === 'link' && (robotsBlocked(n) || /[?&](s|preview|replytocom)=/.test(new URL(n).search))) return;
  queue.push({ url: n, depth });
}

const PROBES = ['/?p=1', '/?page_id=2', '/feed/', '/comments/feed/', '/author/admin/', '/category/uncategorized/', '/category/news/', '/tag/wedding/', '/shop/', '/cart/', '/checkout/', '/my-account/',
  '/product-category/uncategorised/', '/page/2/', '/news/page/2/', '/blog/', '/2019/', '/2020/05/', '/sample-page/', '/hello-world/', '/wp-login.php', '/wp-json/', '/xmlrpc.php', '/?s=marquee',
  '/online-payments/', '/online-payments/thank-you/', '/contact/', '/about/', '/gallery/', '/testimonial/', '/testimonials/', '/index.php', '/home/', '/products/', '/product/'];

async function main() {
  const t0 = Date.now();
  const { txt: robots, sitemaps } = await loadRobots();
  const smList = [...new Set([...sitemaps, `${BASE}/wp-sitemap.xml`, `${BASE}/sitemap.xml`])];
  const sitemapEntries = [];
  for (const sm of smList) for (const e of await readSitemap(sm)) sitemapEntries.push(e);
  for (const e of sitemapEntries) enqueue(e.loc, `sitemap:${e.sitemap.replace(BASE, '')}`);
  enqueue(`${BASE}/`, 'homepage');
  const inv = 'docs/plan/url-inventory-and-redirect-map.csv';
  if (fs.existsSync(inv)) for (const line of fs.readFileSync(inv, 'utf8').split('\n').slice(1)) { const u = line.match(/https:\/\/www\.marqueehire\.ie[^,"]*/)?.[0]; if (u) enqueue(u, 'phase1-inventory'); }
  for (const p of PROBES) enqueue(`${BASE}${p}`, 'pattern-probe');
  const extra = (file, label) => { if (file && fs.existsSync(file)) for (const m of fs.readFileSync(file, 'utf8').matchAll(/https?:\/\/(?:www\.)?marqueehire\.ie[^\s,"]*/g)) enqueue(m[0], label); };
  extra(arg('gsc'), 'gsc-export');
  extra(arg('backlinks'), 'backlinks-export');

  let active = 0;
  await new Promise((resolve) => {
    const tick = () => {
      while (active < CONC && queue.length && pages.size < MAX) {
        const { url, depth } = queue.shift();
        if (pages.has(url)) continue;
        pages.set(url, { url, depth, pending: true });
        active++;
        (async () => {
          const r = await fetchChain(url);
          const rec = { url, depth, status: r.chain.length ? r.chain[0].status : r.status, finalUrl: r.final, finalStatus: r.status, redirectChain: r.chain, redirectLoop: Boolean(r.loop), error: r.error, contentType: r.contentType, xRobots: r.xRobots };
          if (r.body && r.status === 200 && (r.contentType || '').includes('html') && isInternal(r.final)) {
            Object.assign(rec, parsePage(r.final, r.body));
            for (const l of rec.internalLinks) enqueue(l.href, 'link', depth + 1);
          } else if (r.body && r.status === 404) rec.type = '404';
          // a redirect target is a URL in its own right
          if (r.chain.length && isInternal(r.final)) enqueue(r.final, 'redirect-target', depth);
          pages.set(url, rec);
          await sleep(DELAY);
          active--;
          process.stdout.write(`\r${pages.size} fetched, ${queue.length} queued   `);
          tick();
        })();
      }
      if (!active && (!queue.length || pages.size >= MAX)) resolve();
    };
    tick();
  });

  // inlinks + sources
  const recs = [...pages.values()];
  const inlinks = new Map();
  for (const p of recs) for (const l of new Set((p.internalLinks || []).map((x) => x.href))) inlinks.set(l, (inlinks.get(l) || 0) + 1);
  const sitemapSet = new Map(sitemapEntries.map((e) => [normalise(e.loc), e]));
  for (const p of recs) {
    p.inlinks = inlinks.get(p.url) || 0;
    p.sources = [...(sources.get(p.url) || [])];
    p.inSitemap = sitemapSet.has(p.url) ? sitemapSet.get(p.url).sitemap.replace(BASE, '') : null;
    p.sitemapLastmod = sitemapSet.get(p.url)?.lastmod || null;
  }

  const csv = (rows) => rows.map((r) => r.map((v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n') + '\n';
  const html200 = recs.filter((p) => p.finalStatus === 200 && p.title != null && !p.redirectChain?.length);
  fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify({ crawledAt: new Date().toISOString(), base: BASE, robotsTxt: robots, sitemaps: smList, sitemapUrlCount: sitemapEntries.length, pages: recs }, null, 1));
  fs.writeFileSync(path.join(OUT, 'pages.csv'), csv([['url', 'status', 'final_url', 'final_status', 'redirect_hops', 'type', 'title', 'title_length', 'meta_description', 'description_length', 'canonical', 'canonical_self', 'robots_meta', 'x_robots', 'h1_count', 'h1', 'h2_count', 'images', 'images_missing_alt', 'internal_links_out', 'inlinks', 'external_links', 'word_count', 'jsonld_types', 'og_image', 'in_sitemap', 'sitemap_lastmod', 'depth', 'sources'],
    ...recs.sort((a, b) => a.url.localeCompare(b.url)).map((p) => [p.url, p.status, p.finalUrl, p.finalStatus, p.redirectChain?.length || 0, p.type, p.title, p.title?.length, p.metaDescription, p.metaDescription?.length, p.canonical, p.canonical ? normalise(p.canonical) === p.url : '', p.robotsMeta, p.xRobots, p.h1?.length, (p.h1 || []).join(' | '), (p.headings || []).filter((h) => h.level === 2).length, p.images?.length, p.imagesMissingAlt, new Set((p.internalLinks || []).map((l) => l.href)).size, p.inlinks, p.externalLinks, p.wordCount, (p.jsonLd || []).join(' '), p.og?.image, p.inSitemap, p.sitemapLastmod, p.depth, p.sources.join(' ')])]));
  fs.writeFileSync(path.join(OUT, 'links.csv'), csv([['source', 'target', 'anchor', 'nofollow', 'target_status'], ...html200.flatMap((p) => (p.internalLinks || []).map((l) => [p.url, l.href, l.anchor, l.nofollow, pages.get(l.href)?.finalStatus ?? 'not crawled']))]));
  fs.writeFileSync(path.join(OUT, 'images.csv'), csv([['page', 'src', 'alt'], ...html200.flatMap((p) => (p.images || []).map((i) => [p.url, i.src, i.alt]))]));
  fs.writeFileSync(path.join(OUT, 'redirects.csv'), csv([['url', 'hop', 'status', 'location', 'final_url', 'final_status', 'hops_total', 'loop', 'sources'], ...recs.filter((p) => p.redirectChain?.length).flatMap((p) => p.redirectChain.map((c, i) => [p.url, i + 1, c.status, c.location, p.finalUrl, p.finalStatus, p.redirectChain.length, p.redirectLoop, p.sources.join(' ')]))]));

  const byType = {};
  for (const p of html200) byType[p.type] = (byType[p.type] || 0) + 1;
  const dupe = (k) => { const m = new Map(); for (const p of html200) if (p[k]) m.set(p[k], [...(m.get(p[k]) || []), p.url]); return [...m.entries()].filter(([, v]) => v.length > 1).map(([value, urls]) => ({ value, urls })); };
  const summary = {
    crawledAt: new Date().toISOString(), durationSeconds: Math.round((Date.now() - t0) / 1000), base: BASE, sitemaps: smList, sitemapUrls: sitemapEntries.length,
    urlsChecked: recs.length, indexableHtml: html200.filter((p) => !/noindex/i.test(p.robotsMeta || '') && !/noindex/i.test(p.xRobots || '')).length, byType,
    statusCounts: recs.reduce((a, p) => ((a[p.status] = (a[p.status] || 0) + 1), a), {}),
    redirects: recs.filter((p) => p.redirectChain?.length).length, redirectChains: recs.filter((p) => p.redirectChain?.length > 1).map((p) => p.url), redirectLoops: recs.filter((p) => p.redirectLoop).map((p) => p.url),
    notInSitemapButLive: html200.filter((p) => !p.inSitemap).map((p) => p.url),
    sitemapUrlsNot200: recs.filter((p) => p.inSitemap && (p.finalStatus !== 200 || p.redirectChain?.length)).map((p) => `${p.url} → ${p.finalStatus}${p.redirectChain?.length ? ` via ${p.finalUrl}` : ''}`),
    missingTitle: html200.filter((p) => !p.title).map((p) => p.url), missingDescription: html200.filter((p) => !p.metaDescription).length,
    duplicateTitles: dupe('title'), duplicateDescriptions: dupe('metaDescription').length,
    missingCanonical: html200.filter((p) => !p.canonical).length, nonSelfCanonical: html200.filter((p) => p.canonical && normalise(p.canonical) !== p.url).map((p) => `${p.url} → ${p.canonical}`),
    noH1: html200.filter((p) => !p.h1?.length).map((p) => p.url), multipleH1: html200.filter((p) => p.h1?.length > 1).map((p) => p.url),
    imagesTotal: html200.reduce((t, p) => t + (p.images?.length || 0), 0), imagesMissingAlt: html200.reduce((t, p) => t + (p.imagesMissingAlt || 0), 0),
    brokenInternalLinks: [...new Set(html200.flatMap((p) => (p.internalLinks || []).filter((l) => [404, 410, 0].includes(pages.get(l.href)?.finalStatus)).map((l) => `${p.url} → ${l.href}`)))],
    jsonLdTypes: [...new Set(html200.flatMap((p) => p.jsonLd || []))],
  };
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
  console.log(`\nDone in ${summary.durationSeconds}s: ${summary.urlsChecked} URLs checked, ${html200.length} live HTML pages. Output: ${OUT}/`);
}
main().catch((e) => { console.error(e); process.exit(1); });
