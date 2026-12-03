// @ts-check
import { Mixed, model, contentSchema } from './_base.js';

/**
 * Section library: reusable, pre-configured sections (e.g. "Standard CTA banner", "Wedding testimonials")
 * that editors insert into pages. Inserting copies the section so later library edits never change live pages
 * unexpectedly; `usageCount` records how often it was used.
 */
const pageSectionSchema = contentSchema('sec', {
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, maxlength: 300 },
  type: { type: String, required: true, index: true },
  data: { type: Mixed, default: {} },
  settings: { type: Mixed, default: {} },
  category: { type: String, default: 'general', maxlength: 40, index: true },
  usageCount: { type: Number, default: 0 },
});
pageSectionSchema.index({ name: 'text', description: 'text' });
export const PageSection = model('PageSection', pageSectionSchema);
