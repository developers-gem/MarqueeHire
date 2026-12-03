// @ts-check
import { verifyAccess } from '../lib/tokens.js';
import { User, Role, RefreshToken } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { cached } from '../lib/cache.js';
import { securityEvent } from '../services/security.js';

/**
 * Bearer access token → req.user (+ role permissions).
 * The token's `tv` claim must equal the user's tokenVersion, so role/password changes and "sign out everywhere"
 * invalidate existing access tokens immediately (not only at expiry).
 */
export async function authenticate(req, res, next) {
  const h = req.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return next(new AppError(401, 'unauthenticated', 'Please sign in'));
  let claims;
  try { claims = verifyAccess(token); } catch { return next(new AppError(401, 'token_expired', 'Session expired')); }
  const user = await User.findById(claims.sub).lean();
  if (!user || user.status !== 'active' || (user.tokenVersion || 0) !== claims.tv) return next(new AppError(401, 'unauthenticated', 'Please sign in again'));
  // The access token belongs to one sign-in (session family): once that session is signed out or revoked, its access token stops working too.
  if (!claims.sid || !(await RefreshToken.exists({ family: claims.sid, user: user._id, revokedAt: null, expiresAt: { $gt: new Date() } }))) return next(new AppError(401, 'session_revoked', 'This session has been signed out'));
  const role = await cached(`role:${user.role}`, 5_000, () => Role.findById(user.role).lean());
  req.user = { id: String(user._id), name: user.name, email: user.email, role: user.role, permissions: role?.permissions || [], sid: claims.sid };
  next();
}

/** Deny by default: every protected route declares the permission(s) it needs. Denials are security-logged. */
export const requirePerm = (...perms) => (req, res, next) => {
  const have = req.user?.permissions || [];
  if (perms.every((p) => have.includes(p))) return next();
  securityEvent(req, 'permission.denied', { level: 'info', summary: `${req.user?.email} denied ${req.method} ${req.originalUrl} (needs ${perms.join(', ')})` });
  next(new AppError(403, 'forbidden', `You don’t have permission to do this (${perms.join(', ')})`));
};
export const hasPerm = (req, perm) => (req.user?.permissions || []).includes(perm);
