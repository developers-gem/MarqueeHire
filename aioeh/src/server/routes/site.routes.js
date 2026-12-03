// @ts-check
import { z } from 'zod';
import { resource } from '../lib/apiRouter.js';
import * as c from '../controllers/site.controller.js';
import { menuParams, menuBody, settingsParams, formParams, formBody, lookupParams, lookupQuery, auditQuery } from '../validation/site.js';
import { seoSettingsSchema } from '#shared/cms';

export const menus = resource('/menus', { tag: 'Menus', description: 'Header (incl. mega menu), footer columns and legal links. Links are restricted to /paths, https, mailto and tel.' });
menus.get('/', { auth: 'menus.read', summary: 'All menus' }, c.menus);
menus.get('/:key', { auth: 'menus.read', summary: 'One menu', params: menuParams }, c.menu);
menus.put('/:key', { auth: 'menus.write', summary: 'Replace a menu', params: menuParams, body: menuBody }, c.saveMenu);

export const settings = resource('/settings', { tag: 'Website settings', description: 'WebsiteSettings groups: site (business & contact details, social links), header, footer, announcement, commerce, payments, tracking, consent.' });
settings.get('/', { auth: 'settings.read', summary: 'All settings groups' }, c.allSettings);
settings.get('/:group', { auth: 'settings.read', summary: 'One settings group', params: settingsParams }, c.settingGroup);
settings.put('/:group', { auth: 'settings.write', summary: 'Replace a settings group (validated against its schema)', params: settingsParams }, c.saveSettingGroup);

export const seo = resource('/seo', { tag: 'SEO', description: 'Site-wide SEO settings (SEOSettings) and the page SEO audit. Per-item SEO is on each page/collection item; redirects are under /api/redirects.' });
seo.get('/settings', { auth: 'seo.read', summary: 'Site-wide SEO settings' }, c.seoSettings);
seo.put('/settings', { auth: 'seo.write', summary: 'Update site-wide SEO settings', body: seoSettingsSchema }, c.saveSeoSettings);
seo.get('/overview', { auth: 'seo.read', summary: 'SEO health check for every page' }, c.seoOverview);
seo.get('/redirects/export', { auth: 'seo.read', summary: 'Download every redirect as CSV', produces: 'text/csv' }, c.exportRedirects);
seo.post('/redirects/import', { auth: 'seo.write', summary: 'Import redirects from CSV (from,to,code,match,note — or the url-map.csv columns). Same chain/loop checks as the editor; dryRun validates only.', body: z.object({ csv: z.string().min(1).max(1_000_000), dryRun: z.boolean().optional() }) }, c.importRedirects);
seo.get('/not-found', { auth: 'seo.read', summary: '404 monitor: URLs requested on the website that matched nothing', query: z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50), q: z.string().max(200).optional(), showIgnored: z.enum(['true', 'false']).optional().transform((v) => v === 'true') }) }, c.notFoundList);
seo.patch('/not-found/:id', { auth: 'seo.write', summary: 'Ignore / un-ignore a 404 entry', params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }), body: z.object({ ignored: z.boolean() }) }, c.notFoundUpdate);
seo.delete('/not-found/:id', { auth: 'seo.delete', summary: 'Remove a 404 entry', params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }, c.notFoundDelete);

export const forms = resource('/forms', { tag: 'Forms', description: 'Website form definitions (estimate, contact, careers): fields, recipients, copy and retention.' });
forms.get('/', { auth: 'forms.read', summary: 'List forms' }, c.forms);
forms.get('/:key', { auth: 'forms.read', summary: 'Get a form', params: formParams }, c.form);
forms.put('/:key', { auth: 'forms.write', summary: 'Update a form', params: formParams, body: formBody }, c.saveForm);

export const admin = resource('', { tag: 'Admin support', description: 'Editor schemas, reference lookups, dashboard and the audit/security log.' });
admin.get('/schemas', { auth: 'dashboard.read', summary: 'JSON Schemas that drive the admin editors' }, c.schemas);
admin.get('/lookup/:collection', { auth: 'dashboard.read', summary: 'Options for reference pickers', params: lookupParams, query: lookupQuery }, c.lookup);
admin.get('/dashboard', { auth: 'dashboard.read', summary: 'Dashboard counts and recent activity (filtered by permission)' }, c.dashboard);
admin.get('/audit', { auth: 'audit.read', summary: 'Audit and security log', query: auditQuery }, c.auditLog);
