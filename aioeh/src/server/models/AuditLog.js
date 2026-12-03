// @ts-check
import { Schema, Mixed, model, clean } from './_base.js';

/** Append-only audit trail of content changes and security events (kept 2 years). */
const auditSchema = clean(new Schema({
  category: { type: String, enum: ['content', 'security', 'operations'], default: 'content', index: true },
  level: { type: String, enum: ['info', 'warn', 'alert'], default: 'info' },
  actor: { id: String, name: String, email: String },
  action: { type: String, index: true, required: true },
  entityType: { type: String, index: true },
  entityId: String,
  summary: String,
  changes: Mixed,
  ip: String,
  userAgent: String,
  requestId: String,
  at: { type: Date, default: Date.now, index: { expires: 60 * 60 * 24 * 730 } },
}));
auditSchema.index({ entityType: 1, entityId: 1, at: -1 });
auditSchema.index({ 'actor.id': 1, at: -1 });
export const AuditLog = model('AuditLog', auditSchema);
