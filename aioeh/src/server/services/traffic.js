// @ts-check
/**
 * In-process batching for the 404 monitor and redirect hit counts: entries are aggregated in memory and written to
 * MongoDB once a minute (recordTraffic), so monitoring never slows a page down.
 */
import { recordTraffic } from './redirects.js';
import { logger } from '../lib/logger.js';

const MAX = 2000;
const state = (globalThis.__aioehTraffic ||= { notFound: new Map(), redirects: new Map(), timer: null });

function schedule() {
  if (state.timer) return;
  state.timer = setTimeout(flushTraffic, Number(process.env.TRAFFIC_FLUSH_MS || 60_000));
  state.timer.unref?.();
}

/** @param {{ path: string, referrer?: string|null, ua?: string|null }} e */
export function record404({ path, referrer, ua }) {
  const key = String(path || '').slice(0, 500);
  if (!key.startsWith('/')) return;
  const cur = state.notFound.get(key);
  if (cur) cur.count++;
  else if (state.notFound.size < MAX) state.notFound.set(key, { path: key, count: 1, referrer: referrer?.slice(0, 500) || undefined, ua: ua?.slice(0, 300) || undefined });
  schedule();
}

/** @param {Record<string, number>} hits */
export function recordRedirectHits(hits) {
  for (const [from, n] of Object.entries(hits || {})) if (state.redirects.has(from) || state.redirects.size < MAX) state.redirects.set(from, (state.redirects.get(from) || 0) + (Number(n) || 0));
  schedule();
}

export async function flushTraffic() {
  state.timer = null;
  if (!state.notFound.size && !state.redirects.size) return { redirects: 0, notFound: 0 };
  const report = { redirects: Object.fromEntries(state.redirects), notFound: [...state.notFound.values()] };
  state.notFound.clear();
  state.redirects.clear();
  try {
    return await recordTraffic(report);
  } catch (e) {
    logger.warn({ err: e.message }, 'traffic report failed');
    return { redirects: 0, notFound: 0 };
  }
}
