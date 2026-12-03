// @ts-check
/**
 * Server-side transport for the website's API services (server components, metadata, route handlers).
 * Requests are handed straight to the API application in this process — same routing, caching, preview and error
 * handling as browser calls, without an HTTP round trip. Never import this file from a client component.
 */
import { cache } from 'react';
import { getApp } from '@/server/app.js';
import { ensureDb } from '@/server/db.js';
import { makeServices } from './services.js';

function toUrl(path, params) {
  const u = new URL(`http://internal/api/v1${path}`);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  return u;
}

async function call(method, path, { params, headers, data } = {}) {
  await ensureDb();
  const res = await getApp().fetch(new Request(toUrl(path, params), {
    method,
    headers: { accept: 'application/json', ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  }));
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // same shape as an axios error, so toApiError()/orNotFound() work unchanged
    throw Object.assign(new Error(`API ${method} ${path} → ${res.status}`), { response: { status: res.status, data: body } });
  }
  return { status: res.status, data: body };
}

/** axios-like interface consumed by makeServices() */
// GETs are memoised per request (React cache): generateMetadata() and the page share one lookup.
const cachedGet = cache((url, headersJson) => call('GET', url, { headers: JSON.parse(headersJson) }));
const inProcess = {
  get: (path, o = {}) => cachedGet(toUrl(path, o.params).pathname.replace('/api/v1', '') + toUrl(path, o.params).search, JSON.stringify(o.headers || {})),
  delete: (path, o) => call('DELETE', path, o),
  post: (path, data, o) => call('POST', path, { ...o, data }),
  put: (path, data, o) => call('PUT', path, { ...o, data }),
  patch: (path, data, o) => call('PATCH', path, { ...o, data }),
};

export const { contentApi, catalogueApi, postsApi, galleriesApi, testimonialsApi, jobsApi, formsApi, basketApi, paymentsApi, caseStudiesApi } = makeServices(inProcess);
