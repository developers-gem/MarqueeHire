// @ts-check
import { Schema, Mixed, model, clean, contentSchema, seoField } from './_base.js';

/**
 * Page = draft working copy (top level) + `published` snapshot that the website serves.
 * Sections are embedded (`blocks`) so a publish is one atomic write; reusable sections live in PageSection.
 */
const pageSchema = contentSchema('page', {
  path: { type: String, required: true, unique: true, match: /^\/([a-z0-9-]+\/)*$/, maxlength: 300 },
  title: { type: String, required: true, maxlength: 200 },
  template: { type: String, enum: ['standard', 'landing', 'collection', 'legal', 'catalogue', 'utility'], default: 'standard' },
  blocks: { type: [Mixed], default: [] },
  footerBlocks: { type: [Mixed], default: [] },
  seo: seoField,
  status: { type: String, enum: ['draft', 'published', 'unpublished'], default: 'draft', index: true },
  published: { type: Mixed, default: null }, // { path, title, template, blocks, footerBlocks, seo, version, publishedAt, publishedBy }
  dirty: { type: Boolean, default: true },
  version: { type: Number, default: 0 },
  system: { type: Boolean, default: false }, // core pages (home, contact…) cannot be deleted or moved
});
pageSchema.index({ 'published.path': 1 });
pageSchema.index({ title: 'text', path: 'text' });
export const Page = model('Page', pageSchema);

const revisionSchema = clean(new Schema({ page: { type: String, ref: 'Page', index: true }, version: Number, snapshot: Mixed, note: String, createdBy: String, createdByName: String }, { timestamps: true }));
revisionSchema.index({ page: 1, version: -1 }, { unique: true });
export const PageRevision = model('PageRevision', revisionSchema);
