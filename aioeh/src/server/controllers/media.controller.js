// @ts-check
import * as media from '../services/mediaLibrary.js';
import { audit, diff } from '../services/audit.js';
import { securityEvent } from '../services/security.js';
import { AppError } from '../lib/errors.js';

export const list = async (req, res) => res.json(await media.list(req.valid.query));
export const folders = async (req, res) => res.json({ data: await media.folders() });
export const get = async (req, res) => res.json({ data: await media.get(req.valid.params.id) });

export async function upload(req, res) {
  const files = /** @type {any[]} */ (req.files || []);
  if (!files.length) throw new AppError(400, 'no_files', 'Choose at least one file');
  const r = await media.upload(req.user, files, req.body.folder);
  if (r.created.length) await audit(req, 'media.uploaded', 'media', null, `${r.created.length} file(s) uploaded to “${r.folder}”`);
  if (r.failed.length) await securityEvent(req, 'upload.rejected', { level: 'info', summary: `${r.failed.length} upload(s) rejected`, details: r.failed });
  res.status(r.created.length ? 201 : 422).json({ data: r.created, failed: r.failed });
}
export async function external(req, res) {
  const m = await media.addExternal(req.user, req.body);
  await audit(req, 'media.external', 'media', m.id, `External video added: ${req.body.url}`);
  res.status(201).json({ data: m });
}
export async function update(req, res) {
  const { before, after } = await media.update(req.user, req.valid.params.id, req.body);
  await audit(req, 'media.updated', 'media', after.id, `Media “${after.title || after.id}” details updated`, diff({ alt: before.alt, title: before.title, folder: before.folder }, { alt: after.alt, title: after.title, folder: after.folder }));
  res.json({ data: after });
}
export async function replace(req, res) {
  const m = await media.replace(req.user, req.valid.params.id, /** @type {any} */ (req.file));
  await audit(req, 'media.replaced', 'media', m.id, `File for “${m.title || m.id}” replaced`);
  res.json({ data: m });
}
export async function remove(req, res) {
  const d = await media.remove(req.valid.params.id);
  await audit(req, 'media.deleted', 'media', d._id, `Media “${d.title || d.originalName || d._id}” deleted`);
  res.status(204).end();
}
