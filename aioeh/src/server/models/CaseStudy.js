// @ts-check
import { model, contentSchema, seoField, statusField, slugField } from './_base.js';

export const CaseStudy = model('CaseStudy', contentSchema('case', {
  slug: slugField,
  title: { type: String, required: true, maxlength: 160 },
  eventType: { type: String, index: true },
  location: String,
  guests: { type: Number, min: 0 },
  eventDate: String,
  summary: String,
  body: String,
  cover: { type: String, ref: 'Media' },
  gallery: [{ type: String, ref: 'Media' }],
  quote: String,
  quoteAuthor: String,
  status: statusField(),
  seo: seoField,
}));
