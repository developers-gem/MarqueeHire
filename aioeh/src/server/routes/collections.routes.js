// @ts-check
import { z } from 'zod';
import { resource } from '../lib/apiRouter.js';
import { collectionService } from '../services/collections.js';
import { collectionController } from '../controllers/collections.controller.js';
import { listQuery } from '../lib/listQuery.js';
import { contentIdParams } from '../validation/common.js';
import { collectionSchemas, COLLECTION_META } from '#shared/cms';
import * as M from '../models/index.js';
import { prepareRedirect, collapseChains } from '../services/redirects.js';
import { config } from '../config.js';

/** Hosts treated as "this site" when a destination is pasted as a full URL (stored as a /path). */
const siteHosts = () => [new URL(config.SITE_URL).host, 'www.marqueehire.ie', 'marqueehire.ie'];

/** Envelope check only — the collection service validates against the full shared contract (after normalising nulls). */
const anyObject = z.record(z.string(), z.any());

/** API path → collection definition. Keys match @aioeh/shared/cms collectionSchemas / COLLECTION_META. */
export const COLLECTIONS = {
  '/services': { key: 'services', Model: M.Service, idPrefix: 'svc', tag: 'Services' },
  '/products': { key: 'products', Model: M.Product, idPrefix: 'prd', previewType: 'products', tag: 'Products' },
  '/categories': { key: 'categories', Model: M.ProductCategory, idPrefix: 'cat', tag: 'Product categories' },
  '/galleries': { key: 'galleries', Model: M.Gallery, idPrefix: 'gal', tag: 'Galleries' },
  '/testimonials': { key: 'testimonials', Model: M.Testimonial, idPrefix: 'tst', tag: 'Testimonials' },
  '/blog': { key: 'posts', Model: M.BlogPost, idPrefix: 'post', previewType: 'posts', tag: 'Blog', beforeSave: (d) => { if (d.status === 'published' && !d.publishedAt) d.publishedAt = new Date().toISOString(); d.wordCount = String(d.html || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length; } },
  '/faqs': { key: 'faqs', Model: M.FAQ, idPrefix: 'faq', tag: 'FAQs' },
  '/team': { key: 'team', Model: M.TeamMember, idPrefix: 'team', tag: 'Team' },
  '/case-studies': { key: 'caseStudies', Model: M.CaseStudy, idPrefix: 'case', previewType: 'caseStudies', tag: 'Case studies' },
  '/jobs': { key: 'jobs', Model: M.Job, idPrefix: 'job', tag: 'Careers', beforeSave: (d, existing) => { if (!existing) d.postedAt = new Date(); } },
  '/redirects': { key: 'redirects', Model: M.Redirect, idPrefix: 'rd', tag: 'Redirects', 
    // one hop only: destinations are followed through other rules and flattened; loops and catch-alls are refused (services/redirects.js)
    beforeSave: (d, existing) => prepareRedirect(d, existing, { siteHosts: siteHosts() }),
    afterSave: (doc, user, ctx) => (doc.active !== false ? collapseChains(ctx?.repoint, doc.to, user.id) : 0) },
};
/** collection key → API path (used by the admin to build URLs) */
export const COLLECTION_PATHS = Object.fromEntries(Object.entries(COLLECTIONS).map(([p, c]) => [c.key, p]));

export const collectionResources = Object.entries(COLLECTIONS).map(([path, def]) => {
  const meta = COLLECTION_META[def.key];
  const schema = collectionSchemas[def.key];
  const svc = collectionService({ ...def, schema, meta });
  const c = collectionController(svc);
  const p = meta.permission;
  const r = resource(path, { tag: def.tag, description: `${meta.label}. Requires ${p}.* permissions; items with a status need ${p}.publish to go live or to edit a live item.` });
  const sortable = ['updatedAt', 'createdAt', meta.titleField, ...(meta.orderable ? ['order'] : []), ...(def.key === 'posts' ? ['publishedAt'] : []), ...(def.key === 'redirects' ? ['hits', 'lastHitAt'] : []), ...(def.key === 'products' ? ['priceExVatCents'] : [])];
  const query = listQuery({ sort: [...new Set(sortable)], defaultSort: meta.orderable ? 'order' : '-updatedAt', maxLimit: 200, filters: Object.fromEntries((meta.filters || []).map((f) => [f, z.string().trim().max(80)])) });
  r.get('/', { auth: `${p}.read`, summary: `List ${meta.label.toLowerCase()}`, description: `Search (q) across ${(meta.search || []).join(', ')}; filters: ${(meta.filters || []).join(', ') || 'none'}.`, query }, c.list);
  if (meta.orderable) r.post('/reorder', { auth: `${p}.write`, summary: `Set the display order of ${meta.label.toLowerCase()}`, body: z.object({ ids: z.array(z.string().max(80)).min(1).max(500) }) }, c.reorder);
  r.get('/:id', { auth: `${p}.read`, summary: `Get a ${meta.singular.toLowerCase()}`, params: contentIdParams }, c.get);
  r.post('/', { auth: `${p}.write`, summary: `Create a ${meta.singular.toLowerCase()}`, body: anyObject, docBody: schema, responses: { 201: 'Created', 403: 'Publishing requires publish permission', 422: 'Validation error' } }, c.create);
  r.put('/:id', { auth: `${p}.write`, summary: `Update a ${meta.singular.toLowerCase()}`, params: contentIdParams, body: anyObject, docBody: schema }, c.update);
  r.post('/:id/duplicate', { auth: `${p}.write`, summary: 'Duplicate as a draft', params: contentIdParams }, c.duplicate);
  if (svc.hasPreview) r.post('/:id/preview', { auth: `${p}.read`, summary: 'Signed 30-minute preview link', params: contentIdParams }, c.preview);
  r.delete('/:id', { auth: `${p}.delete`, summary: `Delete a ${meta.singular.toLowerCase()}`, params: contentIdParams, responses: { 204: 'Deleted' } }, c.remove);
  return r;
});
