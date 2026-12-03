// @ts-check
import { PageSection } from '../models/index.js';
import * as sections from '../services/sections.js';
import { audit, diff } from '../services/audit.js';
import { paginate, searchFilter } from '../lib/listQuery.js';
import { notFound } from '../lib/errors.js';

export const types = (req, res) => res.json({ data: sections.sectionTypes() });
export async function list(req, res) {
  const q = req.valid.query;
  const filter = { ...searchFilter(q.q, ['name', 'description']), ...(q.type ? { type: q.type } : {}), ...(q.category ? { category: q.category } : {}) };
  res.json(await paginate(PageSection, { filter, sort: q.sort, page: q.page, limit: q.limit }));
}
export async function get(req, res) {
  const d = await PageSection.findById(req.valid.params.id).lean();
  if (!d) throw notFound('Section');
  res.json({ data: { ...d, id: d._id } });
}
export async function create(req, res) {
  const d = await sections.create(req.user, req.body);
  await audit(req, 'sections.created', 'sections', d._id, `Section “${d.name}” saved to the library`);
  res.status(201).json({ data: { ...d, id: d._id } });
}
export async function update(req, res) {
  const { before, doc } = await sections.update(req.user, req.valid.params.id, req.body);
  await audit(req, 'sections.updated', 'sections', doc._id, `Library section “${doc.name}” updated`, diff({ name: before.name, data: before.data }, { name: doc.name, data: doc.data }));
  res.json({ data: { ...doc, id: doc._id } });
}
export async function remove(req, res) {
  const d = await sections.remove(req.valid.params.id);
  await audit(req, 'sections.deleted', 'sections', d._id, `Library section “${d.name}” deleted`);
  res.status(204).end();
}
export async function instantiate(req, res) {
  res.json({ data: await sections.instantiate(req.valid.params.id) });
}
