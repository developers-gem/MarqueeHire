// @ts-check
import { Page } from '../models/index.js';
import * as pages from '../services/pages.js';
import { audit, diff } from '../services/audit.js';
import { paginate, searchFilter } from '../lib/listQuery.js';

export async function list(req, res) {
  const q = req.valid.query;
  const filter = { ...searchFilter(q.q, ['title', 'path']), ...(q.status ? { status: q.status } : {}), ...(q.template ? { template: q.template } : {}) };
  const projection = { published: { path: 1, publishedAt: 1 }, title: 1, path: 1, template: 1, status: 1, dirty: 1, version: 1, system: 1, blocks: { id: 1 }, updatedAt: 1, updatedBy: 1, seo: 1 };
  res.json(await paginate(Page, { filter, sort: q.sort, page: q.page, limit: q.limit, projection, map: (p) => ({ ...pages.summary(p), seo: q.withSeo ? p.seo : undefined }) }));
}
export async function get(req, res) {
  const p = await pages.getPage(req.valid.params.id);
  res.json({ data: { ...p, id: p._id } });
}
export async function create(req, res) {
  const p = await pages.createPage(req.user, req.body);
  await audit(req, 'pages.created', 'pages', p._id, `Page “${p.title}” created (draft)`);
  res.status(201).json({ data: { ...p, id: p._id } });
}
export async function save(req, res) {
  const { before, page: p } = await pages.saveDraft(req.user, req.valid.params.id, req.body);
  await audit(req, 'pages.saved', 'pages', p._id, `Draft of “${p.title}” saved`, diff({ title: before.title, path: before.path, seo: before.seo, sections: before.blocks.map((b) => b.type) }, { title: p.title, path: p.path, seo: p.seo, sections: p.blocks.map((b) => b.type) }));
  res.json({ data: { ...p, id: p._id } });
}
export async function publish(req, res) {
  const r = await pages.publish(req.user, req.valid.params.id, req.body?.note || '');
  await audit(req, 'pages.published', 'pages', r.page._id, `Page “${r.page.title}” published (v${r.version})${r.movedFrom ? ` — moved from ${r.movedFrom}` : ''}`);
  res.json({ data: { id: r.page._id, status: 'published', version: r.version, publishedAt: r.publishedAt, path: r.page.path, redirectedFrom: r.movedFrom } });
}
export async function unpublish(req, res) {
  const p = await pages.unpublish(req.user, req.valid.params.id);
  await audit(req, 'pages.unpublished', 'pages', p._id, `Page “${p.title}” unpublished`);
  res.json({ data: { id: p._id, status: 'unpublished' } });
}
export async function discard(req, res) {
  const p = await pages.discard(req.user, req.valid.params.id);
  await audit(req, 'pages.discarded', 'pages', p._id, `Unpublished changes to “${p.title}” discarded`);
  res.json({ data: { ok: true } });
}
export async function duplicate(req, res) {
  const { source, copy } = await pages.duplicate(req.user, req.valid.params.id);
  await audit(req, 'pages.duplicated', 'pages', copy._id, `Page “${source.title}” duplicated to ${copy.path}`);
  res.status(201).json({ data: { ...copy, id: copy._id } });
}
export async function remove(req, res) {
  const p = await pages.remove(req.valid.params.id);
  await audit(req, 'pages.deleted', 'pages', p._id, `Page “${p.title}” (${p.path}) deleted`);
  res.status(204).end();
}
export async function revisions(req, res) {
  res.json({ data: await pages.revisions(req.valid.params.id) });
}
export async function restore(req, res) {
  const r = await pages.restore(req.user, req.valid.params.id, req.valid.params.rev);
  await audit(req, 'pages.restored', 'pages', r.page, `Version ${r.version} restored into the draft`);
  res.json({ data: { ok: true, version: r.version } });
}
export async function preview(req, res) {
  res.json({ data: await pages.previewLink(req.valid.params.id) });
}
