// @ts-check
import { Schema, Mixed, model, clean } from './_base.js';

/**
 * State of the SANDBOX payment gateway (stands in for the real provider's systems during development and staging).
 * Lives in its own collection so it is obviously separate from our Payment records.
 */
const sandboxSessionSchema = clean(new Schema({
  _id: String, // sbx_sess_…
  amountCents: Number, currency: String, reference: String, description: String, customerEmail: String,
  returnUrl: String, cancelUrl: String, metadata: Mixed,
  status: { type: String, enum: ['open', 'requires_action', 'succeeded', 'failed', 'cancelled', 'expired'], default: 'open' },
  failureReason: String, card: { brand: String, last4: String },
  refunds: { type: [Mixed], default: [] },
  idempotencyKey: { type: String, index: true },
  expiresAt: Date,
}, { timestamps: true }));
export const SandboxSession = model('SandboxSession', sandboxSessionSchema, 'sandbox_gateway_sessions');
