// @ts-check
import { invalidate } from '../lib/cache.js';

/**
 * Called after every CMS write: clears the in-memory caches (API responses, redirect rules, header overlay list) and
 * bumps a content version that proxy.js checks, so redirect rules and pages reflect the change on the next request.
 * One Next.js process serves the website, CMS and API, so no cross-service notification is needed.
 * (A CDN purge hook goes here if a CDN is ever put in front of the HTML.)
 */
// eslint-disable-next-line no-unused-vars
export function contentChanged(kind, paths = []) {
  invalidate();
  globalThis.__aioehContentVersion = (globalThis.__aioehContentVersion || 0) + 1;
}
