// @ts-check
import { model, contentSchema, seoField, statusField, slugField } from './_base.js';

const postSchema = contentSchema('post', {
  slug: slugField,
  legacySlug: String,
  title: { type: String, required: true, maxlength: 200 },
  excerpt: { type: String, maxlength: 400 },
  html: { type: String, default: '' },
  image: { type: String, ref: 'Media' },
  gallery: { type: [{ type: String, ref: 'Media' }], default: [] },
  category: { type: String, default: 'news', index: true },
  author: { type: String, maxlength: 120 },
  status: statusField(),
  publishedAt: { type: Date, index: true },
  wordCount: Number,
  seo: seoField,
});
postSchema.index({ title: 'text', excerpt: 'text' });
export const BlogPost = model('BlogPost', postSchema, 'posts');
