// @ts-check
/**
 * Process start-up, run once by Next.js (src/instrumentation.js) when the server boots:
 * database connection, error monitoring, email transport check, background jobs and configuration warnings.
 */
import { config } from './config.js';
import { ensureDb } from './db.js';
import { logger } from './lib/logger.js';
import { initMonitoring } from '#shared/monitoring';

export async function startServer() {
  if (globalThis.__aioehStarted) return;
  globalThis.__aioehStarted = true;
  if (await initMonitoring({ service: 'app' })) logger.info('error monitoring enabled');
  await ensureDb().catch((e) => logger.error({ err: e }, 'MongoDB connection failed at start-up — retried on the next request'));
  logger.info({ payments: config.PAYMENT_PROVIDER, media: config.MEDIA_PROVIDER, email: config.EMAIL_TRANSPORT }, 'All in One Event Hire app started');

  // Payment reconciliation: re-check sessions stuck in pending (missed webhooks) every 5 minutes.
  if (config.PAYMENT_PROVIDER !== 'none') {
    const { reconcile } = await import('./services/payments/index.js');
    setInterval(() => reconcile().then((r) => r.updated && logger.info(r, 'payments reconciled')).catch((e) => logger.error({ err: e }, 'reconcile failed')), 5 * 60_000).unref();
  }
  // Email: verify SMTP (logged, not fatal: a mail-server outage must not take the website down) and retry failed sends.
  const email = await import('./services/email.js');
  email.verifyEmailTransport().then((r) => (r.ok ? logger.info(r, 'email transport ready') : logger.error(r, 'email transport NOT working — messages will be retried')));
  setInterval(() => email.retryOutbox().catch((e) => logger.error({ err: e }, 'email retry failed')), 5 * 60_000).unref();

  if (config.isProd) {
    if (!config.TURNSTILE_SECRET) logger.warn('TURNSTILE_SECRET is not set: website forms have no bot protection beyond rate limits and the honeypot');
    if (config.MEDIA_PROVIDER === 'local') logger.warn('MEDIA_PROVIDER=local: uploads live on this server’s disk — back up STORAGE_DIR and do not run more than one app instance');
    if (config.PAYMENT_PROVIDER === 'none') logger.info('PAYMENT_PROVIDER=none: Pay Online uses the legacy/offline mode set in the CMS');
  }
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, async () => {
    logger.info({ sig }, 'shutting down');
    const m = await import('mongoose');
    await m.default.disconnect().catch(() => {});
  });
}
