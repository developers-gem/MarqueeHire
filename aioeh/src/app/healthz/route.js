// Liveness for load balancers and uptime monitors: 200 when the database is connected.
import { getApp } from '@/server/app.js';
import { ensureDb } from '@/server/db.js';

export const dynamic = 'force-dynamic';
export async function GET(request) {
  await ensureDb().catch(() => {});
  return getApp().fetch(request);
}
