// @ts-check
/** Tiny in-process cache for hot, rarely-changing reads (settings, menus, redirects). Cleared on every CMS write. */
const store = new Map();
export async function cached(key, ttlMs, loader) {
  const hit = store.get(key);
  if (hit && hit.exp > Date.now()) return hit.value;
  const value = await loader();
  store.set(key, { value, exp: Date.now() + ttlMs });
  return value;
}
export const invalidate = (prefix = '') => { for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k); };
