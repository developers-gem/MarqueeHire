import pino from 'pino';
import { config } from '../config.js';

/** Structured JSON logs. Credentials, cookies and tokens are redacted before anything is written. */
export const logger = pino({
  level: config.isTest ? 'silent' : config.LOG_LEVEL,
  base: { service: 'aioeh-api' },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-revalidate-secret"]', 'req.headers["sandbox-signature"]', 'req.headers["stripe-signature"]', 'req.headers["x-api-key"]', 'req.headers["idempotency-key"]', 'res.headers["set-cookie"]', '*.password', '*.newPassword', '*.currentPassword', '*.token', '*.accessToken', '*.refreshToken', '*.passwordHash'],
    censor: '[redacted]',
  },
});

/** Secret-bearing URL segments (payment links /pay/<token>, preview tokens) are masked before a URL is logged. */
export const maskUrl = (url = '') => String(url)
  .replace(/(\/payment-requests\/)[^/?#]+/g, '$1[redacted]')
  .replace(/([?&](token|preview|t|sig|signature)=)[^&#]+/gi, '$1[redacted]');
