// @ts-check
import { Schema, Mixed, model, clean } from './_base.js';

/** Atomic counters for human-readable numbers. */
export const Counter = model('Counter', new Schema({ _id: String, value: { type: Number, default: 0 } }));

/** Email outbox: every rendered message + SMTP delivery status (also the retry queue). See services/email.js. */
const outboxSchema = clean(new Schema({ to: [String], template: String, subject: String, data: Mixed, html: String, text: String, transport: String, status: String, attempts: { type: Number, default: 0 }, nextAttemptAt: Date, sentAt: Date, providerId: String, error: String }, { timestamps: true }));
outboxSchema.index({ status: 1, nextAttemptAt: 1 });
// sent mail is kept 90 days for support/audit, then expires (personal data minimisation)
outboxSchema.index({ sentAt: 1 }, { expireAfterSeconds: 90 * 86400 });
outboxSchema.index({ createdAt: -1 });
export const Outbox = model('Outbox', outboxSchema);

/** e.g. AIO-W-2026-000123 */
export async function nextNumber(seq, prefix) {
  const c = await Counter.findOneAndUpdate({ _id: seq }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
  return `${prefix}-${new Date().getFullYear()}-${String(c.value).padStart(6, '0')}`;
}
