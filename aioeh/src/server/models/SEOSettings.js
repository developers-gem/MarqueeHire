// @ts-check
import { Schema, model, clean } from './_base.js';

/** Site-wide SEO settings (singleton, _id "seo"). Per-page SEO lives on each document's `seo` field. */
const seoSettingsSchema = clean(new Schema({
  _id: { type: String, default: 'seo', enum: ['seo'] },
  titleTemplate: { type: String, default: '%s | All in One Event Hire', maxlength: 120 },
  defaultTitle: { type: String, maxlength: 120 },
  defaultDescription: { type: String, maxlength: 320 },
  defaultOgImage: { type: String, ref: 'Media' },
  twitterHandle: String,
  allowIndexing: { type: Boolean, default: true },
  robotsExtra: { type: String, maxlength: 2000 },
  verification: { google: String, bing: String },
  organization: { type: { type: String, default: 'LocalBusiness' }, priceRange: String, areaServed: [String] },
  updatedBy: String,
}, { timestamps: true, minimize: false }));
export const SEOSettings = model('SEOSettings', seoSettingsSchema, 'seo_settings');
