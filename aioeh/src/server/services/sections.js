// @ts-check
/** Section library (PageSection): reusable pre-configured sections that editors insert into pages. */
import { PageSection, newId } from '../models/index.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { checkSections } from './pages.js';
import { syncUsage, clearUsage } from './mediaUsage.js';
import { blockJsonSchemas } from '#shared/blocks';

export const sectionTypes = () => blockJsonSchemas();

function validate(section) {
  const { errors, blocks } = checkSections([{ id: 'library', enabled: true, ...section }], 'section');
  if (errors.length) throw unprocessable('This section needs attention', errors.map((e) => ({ ...e, path: e.path.replace(/^section\.0\./, 'section.') })));
  const { id, enabled, ...rest } = blocks[0];
  return rest;
}

export async function create(user, body) {
  const s = validate(body.section);
  const doc = await PageSection.create({ _id: newId('sec'), name: body.name, description: body.description, category: body.category, type: s.type, data: s.data, settings: s.settings || {}, createdBy: user.id, updatedBy: user.id });
  await syncUsage('sections', doc._id, doc.name, s);
  return doc.toObject();
}

export async function update(user, id, body) {
  const before = await PageSection.findById(id).lean();
  if (!before) throw notFound('Section');
  const s = validate(body.section);
  const doc = await PageSection.findByIdAndUpdate(id, { $set: { name: body.name, description: body.description, category: body.category, type: s.type, data: s.data, settings: s.settings || {}, updatedBy: user.id } }, { returnDocument: 'after' }).lean();
  await syncUsage('sections', id, doc.name, s);
  return { before, doc };
}

export async function remove(id) {
  const d = await PageSection.findByIdAndDelete(id).lean();
  if (!d) throw notFound('Section');
  await clearUsage('sections', id);
  return d;
}

/** Returns a fresh copy ready to drop into a page (new section id) and counts the use. */
export async function instantiate(id) {
  const d = await PageSection.findByIdAndUpdate(id, { $inc: { usageCount: 1 } }, { returnDocument: 'after' }).lean();
  if (!d) throw notFound('Section');
  return { id: `${d.type}-${newId('s').slice(2)}`, type: d.type, enabled: true, settings: d.settings || {}, data: d.data };
}
