// @ts-check
/**
 * Security event log: every authentication outcome, permission denial, CSRF/CORS block, rate-limit hit,
 * rejected upload and password-reset event is written to the structured log (level warn) and to the
 * AuditLog (category "security") so administrators can review it in the CMS.
 */
import { AuditLog } from '../models/index.js';
import { logger } from '../lib/logger.js';

/**
 * @param {any} req
 * @param {string} action e.g. "auth.login_failed"
 * @param {{ level?: 'info'|'warn'|'alert', summary?: string, user?: {id?: string, name?: string, email?: string}|null, details?: any }} [o]
 */
export async function securityEvent(req, action, o = {}) {
  const actor = o.user || req?.user || null;
  const entry = {
    category: 'security', level: o.level || 'warn', action, entityType: 'security',
    actor: actor ? { id: actor.id && String(actor.id), name: actor.name, email: actor.email } : { name: 'anonymous' },
    summary: o.summary || action, changes: o.details, ip: req?.ip, userAgent: req?.get?.('user-agent')?.slice(0, 200), requestId: req?.id,
  };
  (entry.level === 'info' ? logger.info : logger.warn).call(logger, { security: true, action, ip: entry.ip, actor: entry.actor.email || entry.actor.name, requestId: entry.requestId, path: req?.originalUrl }, entry.summary);
  try { await AuditLog.create(entry); } catch (e) { logger.error({ err: e }, 'security log write failed'); }
}
