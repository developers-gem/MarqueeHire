// @ts-check
import { Schema, Mixed, model, clean } from './_base.js';

/** Every verified webhook event, stored once (provider + event id is unique) — replays are ignored. */
const webhookEventSchema = clean(new Schema({
  provider: { type: String, required: true },
  eventId: { type: String, required: true },
  type: String,
  providerRef: { type: String, index: true },
  payment: { type: String, index: true },
  status: { type: String, enum: ['received', 'processed', 'ignored', 'failed'], default: 'received' },
  result: String,
  error: String,
  payload: Mixed, // redacted
  receivedAt: { type: Date, default: Date.now, index: { expires: 60 * 60 * 24 * 400 } },
  processedAt: Date,
}));
webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });
export const WebhookEvent = model('WebhookEvent', webhookEventSchema);
