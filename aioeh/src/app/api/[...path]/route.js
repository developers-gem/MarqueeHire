// Every /api/* request (management API, website API, payment webhooks, sandbox gateway) is handled by the server
// application in src/server — one handler, so routing, auth, validation and errors stay in one place.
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
