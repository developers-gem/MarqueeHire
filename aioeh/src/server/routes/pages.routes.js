// @ts-check
import { z } from 'zod';
import { resource } from '../lib/apiRouter.js';
import * as c from '../controllers/pages.controller.js';
import * as s from '../controllers/sections.controller.js';
import { pageBody, pageParams, revisionParams, publishBody, sectionBody, sectionParams, TEMPLATES } from '../validation/pages.js';
import { listQuery, boolParam } from '../lib/listQuery.js';

export const pages = resource('/pages', { tag: 'Pages', description: 'Page builder. Each page has a draft working copy and a published snapshot; the website only ever serves the snapshot. Sections are validated against their schemas (see /api/sections/types).' });
const pageList = listQuery({ sort: ['path', 'title', 'updatedAt', 'createdAt'], defaultSort: 'path', maxLimit: 500, defaultLimit: 200, filters: { status: z.enum(['draft', 'published', 'unpublished']), template: z.enum(TEMPLATES), withSeo: boolParam } });
pages.get('/', { auth: 'pages.read', summary: 'List pages', query: pageList }, c.list);
pages.get('/:id', { auth: 'pages.read', summary: 'Get a page (draft + published snapshot)', params: pageParams }, c.get);
pages.post('/', { auth: 'pages.write', summary: 'Create a draft page', body: pageBody, responses: { 201: 'Created', 422: 'Validation error (field paths, incl. blocks.N.data.field)' } }, c.create);
pages.put('/:id', { auth: 'pages.write', summary: 'Save the draft (live site unchanged)', description: 'Send `expectedUpdatedAt` to get 409 if someone else saved in the meantime.', params: pageParams, body: pageBody, responses: { 200: 'Saved', 409: 'Edit conflict', 422: 'Validation error' } }, c.save);
pages.post('/:id/publish', { auth: 'pages.publish', summary: 'Publish the draft', description: 'Creates a revision; if a live page’s URL changed, a 301 from the old URL is created.', params: pageParams, body: publishBody }, c.publish);
pages.post('/:id/unpublish', { auth: 'pages.publish', summary: 'Take a page offline (not the homepage)', params: pageParams }, c.unpublish);
pages.post('/:id/discard', { auth: 'pages.write', summary: 'Reset the draft to the published version', params: pageParams }, c.discard);
pages.post('/:id/duplicate', { auth: 'pages.write', summary: 'Duplicate as a new draft', params: pageParams }, c.duplicate);
pages.post('/:id/preview', { auth: 'pages.read', summary: 'Signed 30-minute preview link for the draft', params: pageParams }, c.preview);
pages.get('/:id/revisions', { auth: 'pages.read', summary: 'Published versions', params: pageParams }, c.revisions);
pages.post('/:id/revisions/:rev/restore', { auth: 'pages.write', summary: 'Restore a version into the draft', params: revisionParams }, c.restore);
pages.delete('/:id', { auth: 'pages.delete', summary: 'Delete a page (core pages cannot be deleted)', params: pageParams, responses: { 204: 'Deleted' } }, c.remove);

export const sections = resource('/sections', { tag: 'Sections', description: 'Section types (schemas for the page builder) and the reusable section library (PageSection).' });
const sectionList = listQuery({ sort: ['name', 'updatedAt', 'usageCount'], defaultSort: 'name', maxLimit: 200, filters: { type: z.string().max(40), category: z.string().max(40) } });
sections.get('/types', { auth: 'pages.read', summary: 'All section types with JSON Schemas, labels and common settings schema' }, s.types);
sections.get('/', { auth: 'pages.read', summary: 'List library sections', query: sectionList }, s.list);
sections.get('/:id', { auth: 'pages.read', summary: 'Get a library section', params: sectionParams }, s.get);
sections.post('/', { auth: 'pages.write', summary: 'Save a section to the library', body: sectionBody }, s.create);
sections.put('/:id', { auth: 'pages.write', summary: 'Update a library section', params: sectionParams, body: sectionBody }, s.update);
sections.post('/:id/instantiate', { auth: 'pages.write', summary: 'Get a copy of a library section (new id) to insert into a page', params: sectionParams }, s.instantiate);
sections.delete('/:id', { auth: 'pages.delete', summary: 'Delete a library section', params: sectionParams, responses: { 204: 'Deleted' } }, s.remove);
