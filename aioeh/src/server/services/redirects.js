// @ts-check
import { Redirect, Media } from '../models/index.js';
import { cached } from '../lib/cache.js';

export const activeRedirects = () => cached('redirects', 30_000, async () => (await Redirect.find({ active: true }, { from: 1, to: 1, code: 1, match: 1 }).lean()).map((r) => ({ from: r.from, to: r.to || null, code: r.code, match: r.match || 'exact' })));

/** Resolves a requested path (+query) to a redirect rule; legacy WP uploads map to migrated media. */
export async function resolveRedirect(rawPath) {
  let path = rawPath;
  try { path = decodeURIComponent(rawPath); } catch { /* keep raw */ }
  const [p, q] = path.split('?');
  if (p.startsWith('/wp-content/uploads/')) {
    const original = p.replace(/-\d+x\d+(\.[a-z]+)$/i, '$1').replace(/-e\d{10,}(\.[a-z]+)$/i, '$1');
    const m = await Media.findOne({ legacyUrl: new RegExp(`${original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).lean();
    return m && m.provider === 'local' ? { from: p, to: `/media/${m.file}`, code: 301 } : m ? { from: p, to: m.url, code: 301 } : { from: p, to: null, code: 410 };
  }
  const rules = await activeRedirects();
  const variants = [q ? `${p}?${q}` : p, p, p.endsWith('/') ? p : `${p}/`];
  const hit = rules.find((r) => r.match === 'exact' && variants.includes(r.from)) || rules.find((r) => r.match === 'prefix' && p.startsWith(r.from));
  if (hit) Redirect.updateOne({ from: hit.from }, { $inc: { hits: 1 }, $set: { lastHitAt: new Date() } }).catch(() => {});
  return hit || null;
}

// ------------------------------------------------------------------ redirect manager rules (SEO: no chains, no loops, no catch-alls)
import { NotFoundHit } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { invalidate } from '../lib/cache.js';
import { csvCell } from './enquiries.js';
import { wordpressPatternRedirect } from '#shared/redirects';

const fieldError = (field, message) => new AppError(422, 'validation_failed', message, [{ path: field, message }]);

/** Path part of an internal URL ("https://www.marqueehire.ie/a/?x" → "/a/?x"); external URLs are returned unchanged. */
export function normaliseTarget(to, siteHosts = []) {
  if (!to) return to;
  const s = String(to).trim();
  try {
    const u = new URL(s);
    if (siteHosts.includes(u.host)) return `${u.pathname}${u.search}`;
    return s;
  } catch { return s; }
}

/**
 * Validates and flattens a redirect before it is saved:
 *  - `from` must be a /path; a prefix rule on "/" (catch-all) is refused — missing URLs must not all go to the homepage
 *  - the destination is followed through the other rules; a chain is collapsed to its final URL (one hop),
 *    and a destination that leads back to `from` (loop) is refused
 *  - 410 rules have no destination
 * Returns the ids of rules that pointed AT this source, which the caller re-points to the new final target.
 * @param {{ from: string, to?: string, code: number, match?: string, active?: boolean }} d
 * @param {{ _id?: string } | null} existing
 * @param {{ siteHosts?: string[] }} [o]
 */
export async function prepareRedirect(d, existing, o = {}) {
  d.from = String(d.from || '').trim();
  if (!d.from.startsWith('/')) throw fieldError('from', 'The old URL must be a path starting with /');
  if ((d.match || 'exact') === 'prefix' && d.from === '/') throw fieldError('from', 'A prefix rule on "/" would redirect every missing URL — map URLs individually instead');
  if (d.code === 410) { d.to = undefined; return { repoint: [] }; }
  d.to = normaliseTarget(d.to, o.siteHosts);
  if (!d.to) throw fieldError('to', 'Enter a destination (or choose 410 Gone)');
  if (!/^(\/|https?:\/\/)/.test(d.to)) throw fieldError('to', 'Use a /path or a full https:// URL');
  if (d.to === d.from) throw fieldError('to', 'A redirect cannot point to itself');
  const others = (await Redirect.find({ active: true, ...(existing?._id ? { _id: { $ne: existing._id } } : {}) }, { from: 1, to: 1, code: 1, match: 1 }).lean());
  const exact = new Map(others.filter((r) => (r.match || 'exact') === 'exact').map((r) => [r.from, r]));
  const lookup = (p) => exact.get(p) || exact.get(p.endsWith('/') ? p : `${p}/`) || others.find((r) => r.match === 'prefix' && p.startsWith(r.from));
  // follow the destination through existing rules (max 10 hops)
  const isPrefix = (d.match || 'exact') === 'prefix';
  const hitsSelf = (p) => p === d.from || (isPrefix && p.startsWith(d.from));
  let target = d.to;
  const path = [d.from];
  for (let i = 0; i < 10 && target.startsWith('/'); i++) {
    const [p] = target.split('?');
    if (hitsSelf(p) || path.includes(p)) throw fieldError('to', `This would create a redirect loop (${[...path, p].join(' → ')})`);
    path.push(p);
    const next = lookup(p) || wordpressPatternRedirect(p, lookup);
    if (!next) break;
    if (next.code === 410) throw fieldError('to', `The destination ${p} is itself marked 410 Gone`);
    if (!next.to) break;
    target = next.to;
  }
  d.to = target;
  // rules that pointed at this `from` would now form a chain → re-point them to the final target
  const repoint = others.filter((r) => r.code !== 410 && r.to && (r.to === d.from || r.to.split('?')[0] === d.from)).map((r) => r._id);
  return { repoint, target };
}

/** After a save: rules that pointed at the new rule's source are moved to its final destination (keeps every redirect one hop). */
export async function collapseChains(repoint, target, by) {
  if (!repoint?.length || !target) return 0;
  const r = await Redirect.updateMany({ _id: { $in: repoint } }, { $set: { to: target, updatedBy: by } });
  invalidate('redirects');
  return r.modifiedCount;
}

const REDIRECT_COLS = ['from', 'to', 'code', 'match', 'active', 'note', 'source', 'hits', 'lastHitAt'];
export async function exportRedirectsCsv() {
  const items = await Redirect.find({}).sort({ from: 1 }).lean();
  const rows = [REDIRECT_COLS, ...items.map((r) => REDIRECT_COLS.map((k) => (r[k] instanceof Date ? r[k].toISOString() : r[k] ?? '')))];
  return { count: items.length, csv: '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') };
}

/** Minimal RFC 4180 parser (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase().replace(/^existing_url$/, 'from').replace(/^new_url$/, 'to'));
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/**
 * Imports redirects from CSV (columns from,to[,code,match,note] — the url-map.csv columns existing_url,new_url also work).
 * Each row goes through the same validation as the editor; `dryRun` reports without saving.
 */
export async function importRedirectsCsv(text, { dryRun = false, by, siteHosts = [] } = {}) {
  const rows = parseCsv(text);
  if (rows.length > 5000) throw new AppError(422, 'too_many_rows', 'Import at most 5,000 rows at a time');
  const result = { created: 0, updated: 0, unchanged: 0, errors: /** @type {any[]} */ ([]) };
  for (const [i, r] of rows.entries()) {
    const line = i + 2;
    try {
      let from = r.from;
      try { const u = new URL(from); from = `${u.pathname}${u.search}`; } catch { /* already a path */ }
      const d = { from, to: r.to || undefined, code: Number(r.code) || (r.to ? 301 : 410), match: r.match === 'prefix' ? 'prefix' : 'exact', note: r.note || r.notes || undefined, active: r.active ? !/^(false|0|no)$/i.test(r.active) : true };
      if (![301, 302, 410].includes(d.code)) throw fieldError('code', 'code must be 301, 302 or 410');
      const existing = await Redirect.findOne({ from: d.from }).lean();
      const { repoint, target } = await prepareRedirect(d, existing, { siteHosts });
      if (existing && existing.to === d.to && existing.code === d.code && (existing.match || 'exact') === d.match) { result.unchanged++; continue; }
      if (!dryRun) {
        if (existing) await Redirect.updateOne({ _id: existing._id }, { $set: { ...d, updatedBy: by } });
        else await Redirect.create({ ...d, source: 'import', createdBy: by, updatedBy: by });
        await collapseChains(repoint, target, by);
        invalidate('redirects');
      }
      existing ? result.updated++ : result.created++;
    } catch (e) {
      result.errors.push({ line, from: r.from, message: e.message });
    }
  }
  return { ...result, rows: rows.length, dryRun };
}

// ------------------------------------------------------------------ traffic report from the web server (redirect hits + 404 monitor)
const BOT = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|semrush|ahrefs/i;
const IGNORE_404 = /\.(php|asp|aspx|env|git|sql|bak|ini|cgi)(\/|$)|^\/(wp-admin|wp-login|xmlrpc|cgi-bin|\.well-known)\b/i;

/** @param {{ redirects?: Record<string, number>, notFound?: { path: string, count: number, referrer?: string, ua?: string }[] }} report */
export async function recordTraffic(report) {
  const ops = [];
  for (const [from, n] of Object.entries(report.redirects || {}).slice(0, 2000)) {
    ops.push(Redirect.updateOne({ from }, { $inc: { hits: Math.min(Number(n) || 0, 1e6) }, $set: { lastHitAt: new Date() } }));
  }
  let tracked = 0;
  for (const x of (report.notFound || []).slice(0, 2000)) {
    const path = String(x.path || '').slice(0, 500);
    if (!path.startsWith('/') || IGNORE_404.test(path) || path.startsWith('/api/') || path.startsWith('/media/')) continue;
    tracked++;
    const ref = x.referrer ? String(x.referrer).slice(0, 300) : null;
    ops.push(NotFoundHit.updateOne(
      { path },
      { $inc: { hits: Math.min(Number(x.count) || 1, 1e6), bots: BOT.test(x.ua || '') ? 1 : 0 }, $set: { lastSeenAt: new Date() }, $setOnInsert: { firstSeenAt: new Date() }, ...(ref ? { $addToSet: { referrers: ref } } : {}) },
      { upsert: true },
    ));
  }
  await Promise.all(ops);
  return { redirects: Object.keys(report.redirects || {}).length, notFound: tracked };
}

export async function listNotFound({ page = 1, limit = 50, q, showIgnored = false }) {
  const filter = { ...(showIgnored ? {} : { ignored: { $ne: true } }), ...(q ? { path: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } : {}) };
  const [items, total] = await Promise.all([NotFoundHit.find(filter).sort({ hits: -1, lastSeenAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), NotFoundHit.countDocuments(filter)]);
  // drop entries that have since been fixed by a redirect
  const rules = await activeRedirects();
  return {
    items: items.map((x) => ({ id: String(x._id), path: x.path, hits: x.hits, bots: x.bots, firstSeenAt: x.firstSeenAt, lastSeenAt: x.lastSeenAt, referrers: x.referrers.slice(-5), ignored: x.ignored, redirected: rules.some((r) => r.from === x.path || (r.match === 'prefix' && x.path.startsWith(r.from))) })),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}
export const setNotFoundIgnored = (id, ignored) => NotFoundHit.updateOne({ _id: id }, { $set: { ignored } });
export const deleteNotFound = (id) => NotFoundHit.deleteOne({ _id: id });
