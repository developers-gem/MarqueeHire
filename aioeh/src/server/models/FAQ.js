// @ts-check
import { model, contentSchema, statusField } from './_base.js';

export const FAQ = model('FAQ', contentSchema('faq', {
  question: { type: String, required: true, maxlength: 300 },
  answer: { type: String, default: '' },
  group: { type: String, index: true, default: 'general' },
  order: { type: Number, default: 0 },
  status: statusField(['draft', 'published'], 'published'),
}), 'faqs');
