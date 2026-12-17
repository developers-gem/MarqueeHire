// @ts-check
import path from 'node:path';
import { z } from 'zod';

// Project root. Next.js bundles server code into .next/, so paths are resolved from the working directory (where
// `next start`, scripts and tests run), not from this file's location. APP_ROOT overrides it.
const root = path.resolve(/*turbopackIgnore: true*/ process.env.APP_ROOT || process.cwd());

const Env = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  SITE_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  /** none = no integrated gateway (Pay Online uses the legacy link/phone); sandbox = built-in test gateway (dev/staging).
   *  The client's real provider is added as another adapter once confirmed (docs/PAYMENTS.md). "mock" is a legacy alias of sandbox. */
  PAYMENT_PROVIDER: z.enum(['none', 'sandbox', 'mock']).default('none').transform((v) => (v === 'mock' ? 'sandbox' : v)),
  /** Staging only: allow the sandbox gateway while NODE_ENV=production (never on the live site). */
  PAYMENT_SANDBOX_ALLOWED: z.enum(['true', 'false']).default('false'),
  /** Webhook signing secret shared with the provider (sandbox: any long random string; generated per process if empty outside production). */
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  /** Sandbox: deliver webhooks over HTTP to this URL (e.g. https://staging.example/api/v1/webhooks/payments/sandbox); empty = in-process delivery */
  SANDBOX_WEBHOOK_URL: z.string().url().optional(),
  DATA_DIR: z.string().default(path.join(root, 'data')),
  STORAGE_DIR: z.string().default(path.join(root, 'storage')),
  TURNSTILE_SECRET: z.string().optional(),
  LOG_LEVEL: z.string().default('info'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/aioeh'),
  JWT_SECRET: z.string().min(32).default('dev-only-insecure-secret-change-me-0123456789'),
  ADMIN_ORIGIN: z.string().default('http://localhost:5173'),
  REVALIDATE_SECRET: z.string().default('dev-revalidate-secret'),
  MEDIA_PROVIDER: z.enum(['local', 'cloudinary']).default('local'),
  CLOUDINARY_URL: z.string().optional(),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  MAX_VIDEO_MB: z.coerce.number().default(200),
  /** smtp = send through SMTP_URL; outbox = render and store only (development/test) */
  EMAIL_TRANSPORT: z.enum(['outbox', 'smtp']).default('outbox'),
  /** e.g. smtps://user:password@smtp.office365.com:465 (URL-encode the password) */
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default('All in One Event Hire <no-reply@localhost>'),
  EMAIL_REPLY_TO: z.string().optional(),
  /** Optional override for enquiry notification recipient(s) (comma-separated); falls back to CMS form notifyEmails */
  ENQUIRY_NOTIFY_EMAIL: z.string().optional(),
  /** Optional override for online order and payment notification recipient(s) (comma-separated); falls back to WebsiteSettings email */
  ORDER_NOTIFY_EMAIL: z.string().optional(),
  /** Production only: allow EMAIL_TRANSPORT=outbox (e.g. a staging server that must not email customers) */
  ALLOW_OUTBOX_EMAIL: z.enum(['true', 'false']).default('false'),
  /** Public URL of the admin app — used in password-reset emails */
  ADMIN_URL: z.string().url().optional(),
  /** Refresh-token cookie Secure flag (defaults to true in production; only disable behind plain-HTTP dev setups) */
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  /** Refuse passwords found in public breaches (Have I Been Pwned range API, k-anonymity; outbound HTTPS to api.pwnedpasswords.com) */
  PASSWORD_BREACH_CHECK: z.enum(['true', 'false']).default('false'),
  PASSWORD_RESET_MINUTES: z.coerce.number().int().min(5).max(240).default(30),
  /** Requests per minute per IP for the management API (/api/*) */
  API_RATE_LIMIT: z.coerce.number().int().min(10).default(300),
  /** Sign-in / password-reset attempts per 15 minutes per IP */
  AUTH_RATE_LIMIT: z.coerce.number().int().min(3).default(20),
  /** Public writes per minute per IP (enquiries, forms, basket, checkout, payment starts) */
  /** Website API reads per minute per visitor IP (SSR calls from the web server are exempt) */
  PUBLIC_READ_RATE_LIMIT: z.coerce.number().int().min(30).default(600),
  PUBLIC_WRITE_RATE_LIMIT: z.coerce.number().int().min(3).default(10),
});

const parsed = Env.safeParse(process.env);
// `next build` imports server modules with NODE_ENV=production; refuse unsafe settings when the server STARTS, not while building.
const building = process.env.NEXT_PHASE === 'phase-production-build';
if (!parsed.success) {
  console.error('Invalid environment configuration', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
if (!building && parsed.success && parsed.data.NODE_ENV === 'production' && parsed.data.JWT_SECRET.startsWith('dev-only')) {
  console.error('JWT_SECRET must be set in production');
  process.exit(1);
}
if (!building && parsed.success && parsed.data.NODE_ENV === 'production' && parsed.data.PAYMENT_PROVIDER === 'sandbox' && parsed.data.PAYMENT_SANDBOX_ALLOWED !== 'true') {
  console.error('The sandbox payment gateway cannot run in production (set PAYMENT_SANDBOX_ALLOWED=true only on a staging server)');
  process.exit(1);
}
if (!building && parsed.success && parsed.data.NODE_ENV === 'production' && parsed.data.PAYMENT_PROVIDER !== 'none' && !(parsed.data.PAYMENT_WEBHOOK_SECRET?.length >= 24)) {
  console.error('PAYMENT_WEBHOOK_SECRET (24+ characters) is required when a payment provider is enabled in production');
  process.exit(1);
}
if (!building && parsed.success && parsed.data.NODE_ENV === 'production' && parsed.data.REVALIDATE_SECRET === 'dev-revalidate-secret') {
  console.error('REVALIDATE_SECRET must be set in production (same value for the API and the web server)');
  process.exit(1);
}
if (parsed.success && parsed.data.EMAIL_TRANSPORT === 'smtp' && !parsed.data.SMTP_URL) {
  console.error('EMAIL_TRANSPORT=smtp needs SMTP_URL');
  process.exit(1);
}
if (!building && parsed.success && parsed.data.NODE_ENV === 'production' && parsed.data.EMAIL_TRANSPORT !== 'smtp' && parsed.data.ALLOW_OUTBOX_EMAIL !== 'true') {
  console.error('Production needs a real email transport (EMAIL_TRANSPORT=smtp + SMTP_URL) — password resets and enquiry notifications depend on it. On staging set ALLOW_OUTBOX_EMAIL=true.');
  process.exit(1);
}
/** Parse a comma-separated list of email addresses from env config. @param {string | undefined} v */
export const parseEmailList = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);

export const config = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  cookieSecure: parsed.data.COOKIE_SECURE ? parsed.data.COOKIE_SECURE === 'true' : parsed.data.NODE_ENV === 'production',
  adminUrl: (parsed.data.ADMIN_URL || `${parsed.data.ADMIN_ORIGIN.replace(/\/$/, '')}/admin`).replace(/\/$/, ''),
  root,
};
