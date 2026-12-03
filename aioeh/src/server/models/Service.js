// @ts-check
import { model, contentSchema, seoField, statusField, slugField } from './_base.js';

/** Services offered (wedding marquees, corporate events…). Feed service cards and link to their landing page. */
const serviceSchema = contentSchema('svc', {
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: slugField,
  summary: { type: String, maxlength: 300 },
  description: { type: String, default: '' },
  image: { type: String, ref: 'Media' },
  icon: { type: String, default: 'marquee' },
  href: { type: String, maxlength: 500 },
  eventTypes: { type: [String], default: [] },
  featured: { type: Boolean, default: false, index: true },
  order: { type: Number, default: 0 },
  status: statusField(),
  seo: seoField,
});
serviceSchema.index({ order: 1 });
export const Service = model('Service', serviceSchema);
