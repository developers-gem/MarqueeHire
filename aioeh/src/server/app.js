// @ts-check
/**
 * The API application, served by Next.js route handlers (src/app/api/[...path]/route.js, src/app/media/[...path]/route.js).
 *   /api/v1/public/*   website delivery API (+ form/basket/checkout/payment writes) — site origins
 *   /api/v1/webhooks/* payment provider webhooks (raw body, signature verified)
 *   /api/*             management API (auth, RBAC, CRUD) — CMS origin
 *   /media/*           optimised media delivery
 *   /healthz           liveness (database connected)
 *
 * createApp() returns { fetch(Request) → Response, node(req, res) } built on the native HTTP kernel (src/server/http).
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { config } from './config.js';
import { logger, maskUrl } from './lib/logger.js';
import { Router } from './http/router.js';
import { createKernel } from './http/kernel.js';
import { cors, securityHeaders } from './http/middleware.js';
import { publicRouter } from './routes/public.js';
import { mediaRouter } from './routes/media.js';
import { apiRouter } from './routes/index.js';
import { sandboxGatewayRouter } from './routes/sandboxGateway.js';
import { handleWebhook } from './services/payments/index.js';
import { sanitizeRequest } from './middleware/sanitize.js';
import { publicCors, apiCors, publicReadLimiter } from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { securityEvent } from './services/security.js';

// Queries only ever use fields defined in the schemas (defence in depth against operator injection).
mongoose.set('strictQuery', true);

export function createApp() {
  const app = new Router();

  // request id + structured log line per request (media and health checks are not logged)
  app.use((req, res, next) => {
    const incoming = String(req.get('x-request-id') || '');
    req.id = /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    req.log = logger.child({ reqId: req.id });
    res.setHeader('x-request-id', req.id);
    next();
  });
  app.use(securityHeaders({ hsts: config.isProd }));

  app.get('/healthz', async (req, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({ ok: mongoose.connection.readyState === 1 }));
  app.use('/media', mediaRouter);

  // Webhooks: the kernel keeps the raw body for this path (signature verification needs the exact bytes).
  // Signature verified inside the provider adapter; events stored once (replays → { duplicate: true }).
  app.post('/api/v1/webhooks/payments/:provider', async (req, res) => {
    try {
      res.json({ data: await handleWebhook(req.params.provider, req.body, req.headers) });
    } catch (e) {
      if (e.securityEvent) await securityEvent(req, 'payments.webhook_rejected', { level: 'alert', summary: `Payment webhook rejected: ${e.message}` });
      throw e;
    }
  });

  app.use(sanitizeRequest);
  app.use('/api/v1/public', cors(publicCors()), publicReadLimiter, publicRouter);
  // sandbox hosted payment page — only when the sandbox gateway is the configured provider (never on the live site)
  if (config.PAYMENT_PROVIDER === 'sandbox') app.use('/api/v1/sandbox-gateway', sandboxGatewayRouter);
  app.use('/api', cors(apiCors()), apiRouter());
  app.use(notFoundHandler);
  app.use(errorHandler);

  return createKernel(app, {
    trustProxy: 1,
    rawBodyPaths: /^\/api\/v1\/webhooks\//,
    finalHandler: (err, req, res) => (err ? errorHandler(err, req, res, () => {}) : notFoundHandler(req, res)),
    onFinish: (req, res, ms) => {
      if (req.path.startsWith('/media/') || req.path === '/healthz') return;
      logger[res.statusCode >= 500 ? 'error' : 'info']({ req: { id: req.id, method: req.method, url: maskUrl(req.originalUrl), remoteAddress: req.ip, userAgent: req.headers['user-agent'] }, res: { statusCode: res.statusCode }, responseTime: ms }, 'request completed');
    },
  });
}

/** One application instance per process (Next.js route handlers share it). */
let instance = globalThis.__aioehApi;
export function getApp() {
  if (!instance) instance = globalThis.__aioehApi = createApp();
  return instance;
}
