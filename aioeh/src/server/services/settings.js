// @ts-check
/** Website & SEO settings (singleton documents) with a short in-process cache, invalidated on write. */
import { WebsiteSettings, SEOSettings, SETTINGS_GROUPS } from '../models/index.js';
import { settingsSchemas, seoSettingsSchema } from '#shared/cms';
import { cached, invalidate } from '../lib/cache.js';
import { notFound, unprocessable, zodDetails } from '../lib/errors.js';

const loadSite = () => cached('settings:site', 15_000, async () => (await WebsiteSettings.findById('site').lean()) || {});
/** Stored values with schema defaults applied (groups saved before a field existed still get its default). */
const withDefaults = (group, v) => { const r = settingsSchemas[group]?.safeParse(v || {}); return r?.success ? r.data : v || {}; };
export const getSetting = async (group) => withDefaults(group, (await loadSite())[group]);
export const getAllSettings = async () => { const s = await loadSite(); return Object.fromEntries(SETTINGS_GROUPS.map((g) => [g, withDefaults(g, s[g])])); };

export async function updateSetting(group, body, userId) {
  if (!SETTINGS_GROUPS.includes(group) || !settingsSchemas[group]) throw notFound('Settings group');
  const r = settingsSchemas[group].safeParse(body);
  if (!r.success) throw unprocessable('Please fix the highlighted fields', zodDetails(r.error));
  const before = await getSetting(group);
  await WebsiteSettings.updateOne({ _id: 'site' }, { $set: { [group]: r.data, updatedBy: userId } }, { upsert: true });
  invalidate('settings:');
  return { before, after: r.data };
}

export const getSeoSettings = () => cached('settings:seo', 15_000, async () => {
  const d = (await SEOSettings.findById('seo').lean()) || {};
  const { _id, createdAt, updatedAt, __v, ...rest } = d;
  return rest;
});

export async function updateSeoSettings(body, userId) {
  const r = seoSettingsSchema.safeParse(body);
  if (!r.success) throw unprocessable('Please fix the highlighted fields', zodDetails(r.error));
  const before = await getSeoSettings();
  await SEOSettings.updateOne({ _id: 'seo' }, { $set: { ...r.data, updatedBy: userId } }, { upsert: true });
  invalidate('settings:');
  return { before, after: r.data };
}
