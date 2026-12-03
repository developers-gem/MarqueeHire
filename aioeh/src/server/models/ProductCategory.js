// @ts-check
import { model, contentSchema, seoField, statusField, slugField } from './_base.js';

const categorySchema = contentSchema('cat', {
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: slugField,
  legacySlug: String,
  description: String,
  image: { type: String, ref: 'Media' },
  isPackages: Boolean,
  order: { type: Number, default: 0, index: true },
  status: statusField(['draft', 'published'], 'published'),
  seo: seoField,
});
export const ProductCategory = model('ProductCategory', categorySchema, 'categories');
