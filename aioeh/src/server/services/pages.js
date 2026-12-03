// @ts-check
/**
 * Page builder domain logic: validation of sections, draft saves with optimistic concurrency, atomic publish
 * (snapshot + revision + automatic 301 on URL change), discard, duplicate, restore and preview links.
 */
import { Page, PageRevision, Redirect, newId } from '../models/index.js';
import { AppError, notFound, unprocessable } from '../lib/errors.js';
import { validateBlocks } from '#shared/blocks';
import { sanitizeEmbed } from '../lib/html.js';
import { syncUsage, clearUsage } from './mediaUsage.js';
import { contentChanged } from './publish.js';
import { signPreview } from '../lib/tokens.js';
import { config } from '../config.js';
import { normPath } from './content.js';

/** URL spaces owned by typed routes — CMS pages may not shadow them. */
const RESERVED = ['/product/', '/product-hire/', '/news/', '/gallery/', '/careers/', '/real-events/', '/basket/', '/checkout/', '/order/', '/search', '/sitemap/', '/api/', '/media/', '/admin/', '/pay-online/confirmation/'];
const RESERVED_EXACT_OK = ['/product-hire/', '/news/', '/gallery/', '/careers/', '/real-events/', '/pay-online/'];
const PATH_RE = /^\/([a-z0-9]+(-[a-z0-9]+)*\/)*$/;
export const pathOk = (p) => RESERVED_EXACT_OK.includes(p) || !RESERVED.some((r) => p.startsWith(r));

/** Sanitises custom HTML/embeds; returns validated sections with defaults applied. */
export function checkSections(list, key = 'blocks') {
  const v = validateBlocks(list);
  const errors = v.ok ? [] : v.errors.map((e) => ({ path: `${key}.${e.block}.${e.path}`, message: e.message, sectionId: e.id }));
  const blocks = v.blocks.map((b) => (b.type === 'customHtml' ? { ...b, data: { ...b.data, html: sanitizeEmbed(b.data.html) } } : b));
  return { errors, blocks };
}

export function parsePage(body) {
  const path = normPath(body.path || '');
  const errors = [];
  if (!PATH_RE.test(path)) errors.push({ path: 'path', message: 'Use lowercase words separated by dashes, e.g. /marquee-hire/weddings/' });
  else if (!pathOk(path)) errors.push({ path: 'path', message: 'This URL is used by another part of the website' });
  const a = checkSections(body.blocks || [], 'blocks');
  const b = checkSections(body.footerBlocks || [], 'footerBlocks');
  errors.push(...a.errors, ...b.errors);
  const ids = [...a.blocks, ...b.blocks].map((x) => x.id);
  if (new Set(ids).size !== ids.length) errors.push({ path: 'blocks', message: 'Two sections share the same id' });
  if (errors.length) throw unprocessable(errors.some((e) => e.path.startsWith('blocks') || e.path.startsWith('footer')) ? 'Some sections need attention' : 'Please fix the highlighted fields', errors);
  return { title: body.title, path, template: body.template, seo: body.seo, blocks: a.blocks, footerBlocks: b.blocks };
}

export const summary = (p) => ({
  id: p._id, title: p.title, path: p.path, template: p.template, status: p.status, dirty: p.dirty, version: p.version, system: p.system,
  sections: p.blocks?.length || 0, publishedAt: p.published?.publishedAt, livePath: p.published?.path, updatedAt: p.updatedAt, updatedBy: p.updatedBy,
});

const pathTaken = (path, exceptId) => Page.exists({ ...(exceptId ? { _id: { $ne: exceptId } } : {}), $or: [{ path }, { 'published.path': path }] });

export async function getPage(id) {
  const p = await Page.findById(id).lean();
  if (!p) throw notFound('Page');
  return p;
}

export async function createPage(user, body) {
  const data = parsePage({ blocks: [], ...body });
  if (await pathTaken(data.path)) throw unprocessable('URL in use', [{ path: 'path', message: 'Another page already uses this URL' }]);
  const p = await Page.create({ ...data, _id: newId('page'), status: 'draft', dirty: true, version: 0, createdBy: user.id, updatedBy: user.id });
  await syncUsage('pages', p._id, p.title, data);
  return p.toObject();
}

/** Save draft — never affects the live site until published. Optimistic concurrency via expectedUpdatedAt. */
export async function saveDraft(user, id, body) {
  const existing = await getPage(id);
  if (body.expectedUpdatedAt && new Date(body.expectedUpdatedAt).getTime() !== new Date(existing.updatedAt).getTime()) {
    throw new AppError(409, 'conflict', 'This page was changed by someone else since you opened it. Reload to see their changes.');
  }
  const data = parsePage(body);
  if (existing.system && data.path !== existing.path) throw unprocessable('Core page', [{ path: 'path', message: 'The URL of a core page cannot be changed' }]);
  if (data.path !== existing.path && (await pathTaken(data.path, existing._id))) throw unprocessable('URL in use', [{ path: 'path', message: 'Another page already uses this URL' }]);
  const p = await Page.findByIdAndUpdate(existing._id, { $set: { ...data, dirty: true, updatedBy: user.id } }, { returnDocument: 'after' }).lean();
  await syncUsage('pages', p._id, p.title, { blocks: p.blocks, footerBlocks: p.footerBlocks, seo: p.seo, published: p.published });
  return { before: existing, page: p };
}

export async function publish(user, id, note = '') {
  const p = await getPage(id);
  parsePage(p); // re-validate the draft before it goes live
  const version = (p.version || 0) + 1;
  const snapshot = { path: p.path, title: p.title, template: p.template, blocks: p.blocks, footerBlocks: p.footerBlocks, seo: p.seo, version, publishedAt: new Date(), publishedBy: user.name };
  const oldPath = p.status === 'published' ? p.published?.path : null;
  await Page.updateOne({ _id: p._id }, { $set: { published: snapshot, status: 'published', dirty: false, version, updatedBy: user.id } });
  await PageRevision.create({ page: p._id, version, snapshot, note, createdBy: user.id, createdByName: user.name });
  // URL changed on a live page → automatic 301 from the old URL (and collapse chains pointing at it)
  if (oldPath && oldPath !== p.path) {
    await Redirect.updateMany({ to: oldPath }, { $set: { to: p.path } });
    await Redirect.findOneAndUpdate({ from: oldPath }, { $set: { to: p.path, code: 301, match: 'exact', active: true, source: 'auto-path-change', note: `Page “${p.title}” moved` }, $setOnInsert: { _id: newId('rd') } }, { upsert: true });
    await Redirect.deleteOne({ from: p.path }); // the new URL must not itself redirect
  }
  contentChanged('pages', [p.path, ...(oldPath ? [oldPath] : [])]);
  return { page: p, version, publishedAt: snapshot.publishedAt, movedFrom: oldPath && oldPath !== p.path ? oldPath : null };
}

export async function unpublish(user, id) {
  const p = await getPage(id);
  if (p.path === '/') throw new AppError(400, 'home', 'The homepage cannot be unpublished');
  await Page.updateOne({ _id: p._id }, { $set: { status: 'unpublished', dirty: true, updatedBy: user.id } });
  contentChanged('pages', [p.published?.path]);
  return p;
}

export async function discard(user, id) {
  const p = await getPage(id);
  if (!p.published) throw new AppError(400, 'never_published', 'There is no published version to revert to');
  const { path, title, template, blocks, footerBlocks, seo } = p.published;
  await Page.updateOne({ _id: p._id }, { $set: { path, title, template, blocks, footerBlocks, seo, dirty: p.status !== 'published', updatedBy: user.id } });
  return p;
}

export async function duplicate(user, id) {
  const p = await getPage(id);
  const base = p.path === '/' ? '/home' : p.path.replace(/\/$/, '');
  let path = `${base}-copy/`;
  for (let n = 2; await pathTaken(path); n++) path = `${base}-copy-${n}/`;
  const copy = await Page.create({ _id: newId('page'), title: `${p.title} (copy)`, path, template: p.template, blocks: p.blocks, footerBlocks: p.footerBlocks, seo: { ...p.seo, canonical: undefined }, status: 'draft', dirty: true, version: 0, createdBy: user.id, updatedBy: user.id });
  await syncUsage('pages', copy._id, copy.title, { blocks: copy.blocks, footerBlocks: copy.footerBlocks });
  return { source: p, copy: copy.toObject() };
}

export async function remove(id) {
  const p = await getPage(id);
  if (p.system) throw new AppError(400, 'system_page', 'Core pages cannot be deleted (unpublish instead)');
  await Page.deleteOne({ _id: p._id });
  await PageRevision.deleteMany({ page: p._id });
  await clearUsage('pages', p._id);
  contentChanged('pages', [p.published?.path]);
  return p;
}

export async function revisions(id) {
  const revs = await PageRevision.find({ page: id }, { snapshot: 0 }).sort({ version: -1 }).limit(50).lean();
  return revs.map((r) => ({ id: String(r._id), version: r.version, note: r.note, by: r.createdByName, at: r.createdAt }));
}

export async function restore(user, id, rev) {
  const r = await PageRevision.findOne({ _id: rev, page: id }).lean();
  if (!r) throw notFound('Revision');
  const { title, template, blocks, footerBlocks, seo, path } = r.snapshot;
  await Page.updateOne({ _id: r.page }, { $set: { title, template, blocks, footerBlocks, seo, path, dirty: true, updatedBy: user.id } });
  return r;
}

/** Signed 30-minute link that renders the current draft on the real website (noindex, no-store). */
export async function previewLink(id) {
  const p = await getPage(id);
  const token = signPreview('page', p._id);
  return { token, url: `${config.SITE_URL.replace(/\/$/, '')}${p.path}?preview=${encodeURIComponent(token)}`, expiresInMinutes: 30 };
}

