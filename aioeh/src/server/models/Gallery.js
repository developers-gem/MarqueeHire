// @ts-check
import { Schema, model, contentSchema, seoField, statusField, slugField } from './_base.js';

export const Gallery = model('Gallery', contentSchema('gal', {
  slug: slugField,
  title: { type: String, required: true, maxlength: 140 },
  eventType: { type: String, index: true },
  description: String,
  cover: { type: String, ref: 'Media' },
  images: { type: [new Schema({ media: { type: String, ref: 'Media' }, caption: String }, { _id: false })], default: [] },
  order: { type: Number, default: 0 },
  status: statusField(['draft', 'published'], 'published'),
  seo: seoField,
}));
