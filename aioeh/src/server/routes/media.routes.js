// @ts-check
import { resource } from '../lib/apiRouter.js';
import * as c from '../controllers/media.controller.js';
import { uploader } from '../services/mediaLibrary.js';
import { mediaParams, mediaListQuery, uploadBody, externalBody, mediaPatchBody } from '../validation/media.js';

const r = resource('/media', { tag: 'Media', description: 'Media library. Uploads: multipart `files[]` (max 20), images re-encoded to WebP ≤2400px with EXIF stripped, content sniffed, SVG blocked. Delete is refused (409) while an item is in use.' });
r.get('/', { auth: 'media.read', summary: 'List/search media', query: mediaListQuery }, c.list);
r.get('/folders', { auth: 'media.read', summary: 'Folders with item counts' }, c.folders);
r.get('/:id', { auth: 'media.read', summary: 'Media item with usage', params: mediaParams }, c.get);
r.post('/upload', { auth: 'media.write', summary: 'Upload files', consumes: 'multipart/form-data', pre: [uploader.array('files', 20)], body: uploadBody, responses: { 201: 'Uploaded (see `failed` for rejected files)', 413: 'Too large', 415: 'Unsupported type' } }, c.upload);
r.post('/external', { auth: 'media.write', summary: 'Add a YouTube/Vimeo video by URL', body: externalBody }, c.external);
r.patch('/:id', { auth: 'media.write', summary: 'Update alt text, title, description, folder, tags, focal point', params: mediaParams, body: mediaPatchBody }, c.update);
r.post('/:id/replace', { auth: 'media.write', summary: 'Replace the file, keeping the id', consumes: 'multipart/form-data', params: mediaParams, pre: [uploader.single('file')] }, c.replace);
r.delete('/:id', { auth: 'media.delete', summary: 'Delete (refused while in use)', params: mediaParams, responses: { 204: 'Deleted', 409: 'In use' } }, c.remove);
export default r;
