// @ts-check
/**
 * Server-side error monitoring (API and SSR web server). Off unless SENTRY_DSN is set; never sends personal data:
 * no IPs, cookies, auth headers, request bodies or query strings (payment-link and preview tokens live in URLs).
 */
let sentry = null;

/** Removes personal data and secrets from an error event before it leaves the server. @param {any} event */
export function scrubEvent(event) {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.query_string;
    if (event.request.url) event.request.url = event.request.url.split('?')[0].replace(/(\/payment-requests\/|\/pay\/)[^/]+/g, '$1[redacted]');
    if (event.request.headers) for (const h of Object.keys(event.request.headers)) if (/authorization|cookie|secret|signature|token|key|forwarded/i.test(h)) delete event.request.headers[h];
  }
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  return event;
}

/** @param {{ service: string, release?: string }} o */
export async function initMonitoring({ service, release }) {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  const Sentry = await import('@sentry/node');
  Sentry.init({
    dsn,
    environment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    release: release || process.env.APP_VERSION || undefined,
    sendDefaultPii: false,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0),
    initialScope: { tags: { service } },
    beforeSend: scrubEvent,
  });
  sentry = Sentry;
  process.on('unhandledRejection', (e) => captureError(e, { kind: 'unhandledRejection' }));
  return true;
}

/** @param {unknown} err @param {Record<string, unknown>} [context] */
export function captureError(err, context) {
  if (!sentry) return;
  sentry.withScope((scope) => { if (context) scope.setContext('context', context); sentry.captureException(err); });
}
export const monitoringEnabled = () => Boolean(sentry);
