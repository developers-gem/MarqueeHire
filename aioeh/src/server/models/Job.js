// @ts-check
import { model, contentSchema, seoField, statusField, slugField } from './_base.js';

/** Careers vacancies (supporting collection). */
export const Job = model('Job', contentSchema('job', {
  slug: slugField, title: { type: String, required: true }, location: String, type: String, summary: String, html: String,
  closingDate: String, postedAt: Date, status: statusField(['draft', 'published'], 'published'), seo: seoField,
}));
