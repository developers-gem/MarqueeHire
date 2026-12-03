// /sitemap.xml is generated from the CMS by the server application (cached; refreshed on publish).
import { getApp } from '@/server/app.js';
import { ensureDb } from '@/server/db.js';

export const dynamic = 'force-dynamic';
export async function GET(request) {
  await ensureDb();
  const url = new URL(request.url);
  return getApp().fetch(new Request(new URL('/api/v1/public/sitemap.xml' + url.search, url), { headers: request.headers }));
}
