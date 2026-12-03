// @ts-check
import { model, contentSchema, statusField } from './_base.js';

export const Testimonial = model('Testimonial', contentSchema('tst', {
  author: { type: String, required: true, maxlength: 140 },
  headline: { type: String, maxlength: 120 },
  quote: { type: String, required: true, maxlength: 3000 },
  eventType: { type: String, index: true },
  location: { type: String, maxlength: 80 },
  featured: { type: Boolean, index: true },
  order: { type: Number, default: 0 },
  status: statusField(['draft', 'published'], 'published'),
  legacySlug: String,
}));
