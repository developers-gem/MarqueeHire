// @ts-check
import axios from 'axios';

/**
 * Browser transport: same-origin /api/v1 (first-party cookies, no CORS). Server components use ./server.js instead.
 */
export const http = axios.create({
  baseURL: '/api/v1',
  timeout: 12_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

/**
 * @typedef {{status: number, code: string, message: string, fieldErrors: Record<string, string>}} ApiError
 * @param {unknown} err @returns {ApiError}
 */
export function toApiError(err) {
  const e = /** @type {any} */ (err);
  const status = e?.response?.status ?? 0;
  const body = e?.response?.data?.error;
  const fieldErrors = Object.fromEntries((body?.details || []).filter((d) => d.path).map((d) => [d.path, d.message]));
  return {
    status,
    code: body?.code || (status ? 'error' : 'network_error'),
    message: body?.message || (status ? 'Something went wrong. Please try again.' : 'We couldn’t reach the server. Check your connection and try again.'),
    fieldErrors,
  };
}

/** Unwraps `{ data }` envelopes. */
export const unwrap = (res) => res.data.data;
export const unwrapWithMeta = (res) => ({ items: res.data.data, meta: res.data.meta, ...(res.data.facets ? { facets: res.data.facets } : {}) });
