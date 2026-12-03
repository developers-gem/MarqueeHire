// @ts-check
import { audit, diff } from '../services/audit.js';

/** HTTP handlers for one collection service. */
export function collectionController(svc) {
  const { meta, key, label } = svc;
  const out = (d) => ({ ...d, id: d._id });
  return {
    async list(req, res) {
      const { page, limit, sort, q, ...filters } = req.valid.query;
      res.json(await svc.list({ page, limit, sort, q }, filters));
    },
    async get(req, res) { res.json({ data: out(await svc.get(req.valid.params.id)) }); },
    async create(req, res) {
      const doc = await svc.create(req.user, req.body);
      await audit(req, `${key}.created`, key, doc._id, `${meta.singular} “${label(doc)}” created`);
      res.status(201).json({ data: out(doc) });
    },
    async update(req, res) {
      const { before, doc } = await svc.update(req.user, req.valid.params.id, req.body);
      await audit(req, `${key}.updated`, key, doc._id, `${meta.singular} “${label(doc)}” updated`, diff(before, doc));
      res.json({ data: out(doc) });
    },
    async remove(req, res) {
      const d = await svc.remove(req.valid.params.id);
      await audit(req, `${key}.deleted`, key, d._id, `${meta.singular} “${label(d)}” deleted`);
      res.status(204).end();
    },
    async duplicate(req, res) {
      const doc = await svc.duplicate(req.user, req.valid.params.id);
      await audit(req, `${key}.duplicated`, key, doc._id, `${meta.singular} “${label(doc)}” duplicated`);
      res.status(201).json({ data: out(doc) });
    },
    async reorder(req, res) {
      await svc.reorder(req.body.ids);
      await audit(req, `${key}.reordered`, key, null, `${meta.label} reordered`);
      res.json({ data: { ok: true } });
    },
    async preview(req, res) { res.json({ data: await svc.previewLink(req.valid.params.id) }); },
  };
}
