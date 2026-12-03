// @ts-check
import { Schema, Mixed, model, clean } from './_base.js';

/**
 * Website settings (singleton, _id "site"): one sub-document per settings group, each validated on write
 * against @aioeh/shared/cms settingsSchemas.
 */
export const SETTINGS_GROUPS = ['site', 'header', 'footer', 'announcement', 'commerce', 'payments', 'tracking', 'consent'];
const websiteSettingsSchema = clean(new Schema({
  _id: { type: String, default: 'site', enum: ['site'] },
  ...Object.fromEntries(SETTINGS_GROUPS.map((g) => [g, { type: Mixed, default: {} }])),
  updatedBy: String,
}, { timestamps: true, minimize: false }));
export const WebsiteSettings = model('WebsiteSettings', websiteSettingsSchema, 'website_settings');
