// @ts-check
/**
 * Payment provider adapter contract (docs/plan/04 §J.2, docs/PAYMENTS.md).
 *
 * The client's gateway is NOT yet confirmed, so the registry holds:
 *   - none:    no integrated gateway — Pay Online links to the existing (legacy) payment page or asks customers to phone.
 *   - sandbox: built-in test gateway with the same contract as a real hosted-payment provider (dev + staging only).
 * Adding the approved provider = one new file implementing this interface + registering it below; nothing else changes.
 *
 * @typedef {'pending'|'succeeded'|'failed'|'cancelled'|'expired'} ProviderPaymentStatus
 * @typedef {{ refundRef: string, amountCents: number, status: 'pending'|'succeeded'|'failed' }} ProviderRefund
 * @typedef {Object} PaymentProvider
 * @property {string} name
 * @property {string} label
 * @property {{ refunds: boolean, partialRefunds: boolean, hostedPage: boolean, retrieve: boolean }} capabilities
 * @property {(p: { paymentId: string, amountCents: number, currency: string, reference: string, description: string, customerEmail?: string, returnUrl: string, cancelUrl: string, idempotencyKey: string, metadata?: Record<string, string> }) => Promise<{ providerRef: string, redirectUrl: string, expiresAt?: Date }>} createSession
 *   Server-side session creation; the customer is redirected to the provider's hosted page (card data never touches our servers).
 * @property {(providerRef: string) => Promise<{ status: ProviderPaymentStatus, amountCents: number, currency: string, failureReason?: string, method?: { brand?: string, last4?: string, type?: string }, refunds: ProviderRefund[] }>} retrieve
 *   Authoritative server-to-server lookup — used on return from the hosted page and by reconciliation.
 * @property {(req: { rawBody: Buffer, headers: Record<string, any> }) => { eventId: string, type: string, providerRef: string, status?: ProviderPaymentStatus, amountCents?: number, currency?: string, failureReason?: string, method?: object, refund?: ProviderRefund, raw: any }} parseWebhook
 *   MUST verify the signature (throwing a 401 AppError when invalid) before returning anything.
 * @property {(p: { providerRef: string, amountCents: number, reason?: string, idempotencyKey: string }) => Promise<ProviderRefund>} [refund]
 */
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { sandboxProvider } from './sandbox.js';

/** @type {PaymentProvider} */
export const noneProvider = {
  name: 'none',
  label: 'No integrated gateway',
  capabilities: { refunds: false, partialRefunds: false, hostedPage: false, retrieve: false },
  async createSession() { throw new AppError(503, 'payments_unavailable', 'Online card payments are not available yet. Please call us on 053 918 4535 to pay by card.'); },
  async retrieve() { throw new AppError(503, 'payments_unavailable', 'No payment provider configured'); },
  parseWebhook() { throw new AppError(404, 'not_found', 'No payment provider configured'); },
};

const REGISTRY = { none: noneProvider, sandbox: sandboxProvider };

/** @returns {PaymentProvider} */
export function getProvider(name = config.PAYMENT_PROVIDER) {
  const p = REGISTRY[name];
  if (!p) throw new AppError(404, 'not_found', 'Unknown payment provider');
  if (p.name === 'sandbox' && config.isProd && config.PAYMENT_SANDBOX_ALLOWED !== 'true') throw new Error('The sandbox payment gateway must never run on the live site');
  return p;
}
export const providerInfo = () => { const p = getProvider(); return { name: p.name, label: p.label, capabilities: p.capabilities, sandbox: p.name === 'sandbox' }; };
