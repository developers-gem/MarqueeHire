// @ts-check
import { AuditLog } from '../models/index.js';
import { logger } from '../lib/logger.js';

const SECRET_KEYS = /password|token|secret|hash/i;
const redact = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.map(redact) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : redact(x)]))) : v);

/** Shallow diff of top-level fields (keeps the audit log readable and small). */
export function diff(before = {}, after = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    if (['updatedAt', 'createdAt', '__v', 'updatedBy'].includes(k)) continue;
    const a = JSON.stringify(before?.[k]); const b = JSON.stringify(after?.[k]);
    if (a !== b) out[k] = { from: a && a.length > 300 ? '[changed]' : before?.[k], to: b && b.length > 300 ? '[changed]' : after?.[k] };
  }
  return redact(out);
}

export async function audit(req, action, entityType, entityId, summary, changes) {
  try {
    await AuditLog.create({ actor: req.user ? { id: req.user.id, name: req.user.name, email: req.user.email } : { name: 'system' }, action, entityType, entityId: entityId && String(entityId), summary, changes: changes && redact(changes), ip: req.ip });
  } catch (e) { logger.error({ err: e }, 'audit write failed'); }
}
