// @ts-check
/**
 * Server-only data helpers for layouts and pages (Next.js server components).
 */
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { contentApi } from './api/server.js';
import { startsWithImage } from './page-chrome.js';
import { Page } from '@/server/models/index.js';
import { ensureDb } from '@/server/db.js';
import { cached } from '@/server/lib/cache.js';

export const siteUrl = () => (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

/** CMS bootstrap (settings, menus, consent…) + absolute site URL — once per request. */
export const getRoot = cache(async () => ({ bootstrap: await contentApi.bootstrap(), siteUrl: siteUrl() }));

/** Paths of published pages that open with a full-bleed image (header renders transparent over them). Cached 60 s, cleared on publish. */
export async function getOverlayPaths() {
  await ensureDb();
  return cached('overlay-paths', 60_000, async () => (await Page.find({ status: 'published' }, { 'published.path': 1, 'published.blocks': 1 }).lean())
    .filter((p) => startsWithImage((p.published?.blocks || []).filter((b) => b && b.enabled !== false)))
    .map((p) => p.published.path));
}

/** API 404 → Next.js not-found page; anything else is rethrown (error boundary). */
export async function orNotFound(promise) {
  try {
    return await promise;
  } catch (e) {
    if (/** @type {any} */ (e)?.response?.status === 404) notFound();
    throw e;
  }
}

/** A CMS page by path (also provides header blocks + SEO for typed routes like /news/). */
export async function loadCmsPage(path, preview) {
  const page = await orNotFound(contentApi.page(path, preview));
  return { page, preview: Boolean(page.preview) };
}

/** Next.js page props → plain values. */
export async function readProps(props) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams]);
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams || {})) for (const x of [].concat(v)) if (x !== undefined) sp.append(k, String(x));
  return { params: params || {}, searchParams: sp, preview: sp.get('preview') || undefined };
}
