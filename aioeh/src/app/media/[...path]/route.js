// Optimised media delivery (/media/*): on-the-fly resizing and WebP, served by the server application.
import { getApp } from '@/server/app.js';
import { ensureDb } from '@/server/db.js';

export const dynamic = 'force-dynamic';

async function handle(request) {
  try {
    await ensureDb();
  } catch {
    return Response.json({ error: { code: 'unavailable', message: 'Service temporarily unavailable' } }, { status: 503, headers: { 'Retry-After': '10', 'Cache-Control': 'no-store' } });
  }
  return getApp().fetch(request);
}
export { handle as GET, handle as HEAD, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as OPTIONS };
