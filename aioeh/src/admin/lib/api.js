// Admin API client. The access token lives only in memory; the refresh token is an httpOnly cookie.
import axios from 'axios';

let accessToken = null;
let refreshing = null;
const listeners = new Set();
export const onAuthChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const setAccessToken = (t) => { accessToken = t; };

export const api = axios.create({ baseURL: '/api', headers: { 'X-Requested-With': 'aioeh-admin' }, withCredentials: true, timeout: 60_000 });

api.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

export async function refreshSession() {
  refreshing ||= api.post('/auth/refresh').then((r) => { accessToken = r.data.data.accessToken; return r.data.data.user; }).finally(() => { refreshing = null; });
  return refreshing;
}

// Silent refresh on 401, single in-flight refresh shared by concurrent requests.
api.interceptors.response.use(undefined, async (err) => {
  const cfg = err.config || {};
  if (err.response?.status === 401 && !cfg._retried && !String(cfg.url).startsWith('/auth/')) {
    cfg._retried = true;
    try {
      const user = await refreshSession();
      listeners.forEach((l) => l(user));
      return api(cfg);
    } catch {
      accessToken = null;
      listeners.forEach((l) => l(null));
    }
  }
  throw err;
});

/** Normalised error: { status, message, fields: { 'path.to.field': 'message' }, details } */
export function apiError(e) {
  const b = e?.response?.data?.error;
  const fields = {};
  for (const d of b?.details || []) if (d?.path && !fields[d.path]) fields[d.path] = d.message;
  return { status: e?.response?.status || 0, code: b?.code, message: b?.message || (e?.response ? 'Something went wrong' : 'Cannot reach the server'), fields, details: b?.details || [] };
}
export const unwrap = (r) => r.data.data;

/** Collection key (shared contracts) → management API path. */
export const COL_PATH = { services: '/services', products: '/products', categories: '/categories', posts: '/blog', galleries: '/galleries', testimonials: '/testimonials', faqs: '/faqs', team: '/team', caseStudies: '/case-studies', jobs: '/jobs', redirects: '/redirects' };
