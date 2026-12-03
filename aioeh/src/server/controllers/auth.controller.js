// @ts-check
import * as auth from '../services/auth.js';
import { User, Role } from '../models/index.js';
import { AppError, unprocessable } from '../lib/errors.js';
import { audit } from '../services/audit.js';
import { securityEvent } from '../services/security.js';
import { config } from '../config.js';

export const COOKIE = 'aio_rt';
/** Refresh cookie: httpOnly (no JS access), Secure in production, SameSite=Strict, scoped to the auth endpoints only. */
export const cookieOpts = () => ({ httpOnly: true, secure: config.cookieSecure, sameSite: /** @type {'strict'} */ ('strict'), path: '/api/auth', maxAge: 14 * 86400_000 });
const clearCookie = (res) => res.clearCookie(COOKIE, { path: '/api/auth', httpOnly: true, secure: config.cookieSecure, sameSite: 'strict' });
const meta = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

export async function login(req, res) {
  try {
    const r = await auth.login(req.body.email, req.body.password, meta(req));
    res.cookie(COOKIE, r.refreshToken, cookieOpts());
    const user = { id: r.user.id, name: r.user.name, email: r.user.email };
    await securityEvent(req, 'auth.login', { level: 'info', user, summary: `${r.user.name} signed in` });
    res.json({ data: { accessToken: r.accessToken, user: r.user } });
  } catch (e) {
    if (e.status === 423 || e.locked) await securityEvent(req, 'auth.account_locked', { level: 'alert', summary: `Account ${req.body.email} locked after repeated failed sign-ins` });
    else await securityEvent(req, 'auth.login_failed', { summary: `Failed sign-in for ${req.body.email}${e.disabled ? ' (account disabled)' : ''}` });
    throw e;
  }
}

export async function refresh(req, res) {
  try {
    const r = await auth.refresh(req.cookies?.[COOKIE], meta(req));
    res.cookie(COOKIE, r.refreshToken, cookieOpts());
    res.json({ data: { accessToken: r.accessToken, user: r.user } });
  } catch (e) {
    clearCookie(res);
    if (e.reuse) await securityEvent(req, 'auth.token_reuse', { level: 'alert', user: { id: e.userId }, summary: 'Refresh token reuse detected — session revoked' });
    throw e;
  }
}

export async function logout(req, res) {
  const userId = await auth.logout(req.cookies?.[COOKIE]);
  clearCookie(res);
  if (userId) await securityEvent(req, 'auth.logout', { level: 'info', user: { id: userId }, summary: 'Signed out' });
  res.status(204).end();
}

export async function logoutAll(req, res) {
  await auth.revokeAll(req.user.id, 'logout_all');
  clearCookie(res);
  await securityEvent(req, 'auth.logout_all', { level: 'info', summary: `${req.user.name} signed out of every device` });
  res.status(204).end();
}

export async function me(req, res) {
  const u = await User.findById(req.user.id).lean();
  res.json({ data: auth.publicUser(u, await Role.findById(u.role).lean()) });
}

export async function updateMe(req, res) {
  const b = req.body;
  const u = await User.findById(req.user.id).select('+passwordHash');
  if (b.name) u.name = b.name;
  if (b.newPassword) {
    const argon2 = (await import('argon2')).default;
    if (!b.currentPassword || !(await argon2.verify(u.passwordHash, b.currentPassword))) {
      await securityEvent(req, 'auth.password_change_failed', { summary: 'Wrong current password when changing password' });
      throw unprocessable('Check your current password', [{ path: 'currentPassword', message: 'Current password is incorrect' }]);
    }
    const problem = await auth.checkNewPassword(b.newPassword, { email: u.email, name: u.name });
    if (problem) throw unprocessable(problem, [{ path: 'newPassword', message: problem }]);
    u.passwordHash = await auth.hashPassword(b.newPassword);
    u.passwordChangedAt = new Date();
  }
  await u.save();
  if (b.newPassword) {
    await auth.revokeAll(u._id, 'password_changed');
    await securityEvent(req, 'auth.password_changed', { level: 'info', summary: `${u.name} changed their password (all sessions signed out)` });
  } else await audit(req, 'users.self_updated', 'users', u._id, `${u.name} updated their profile`);
  res.json({ data: { ok: true, reauthenticate: Boolean(b.newPassword) } });
}

/** Always 202 with the same message: never reveals whether an account exists. */
export async function forgotPassword(req, res) {
  const r = await auth.requestPasswordReset(req.body.email, meta(req));
  await securityEvent(req, 'auth.password_reset_requested', { level: 'info', user: r.userId ? { id: r.userId, email: req.body.email } : null, summary: `Password reset requested for ${req.body.email}${r.sent ? '' : r.throttled ? ' (throttled)' : ' (no active account)'}` });
  res.status(202).json({ data: { ok: true, message: 'If an account exists for that email, we’ve sent a link to reset the password. It expires in ' + config.PASSWORD_RESET_MINUTES + ' minutes.' } });
}

export async function resetPassword(req, res) {
  try {
    const u = await auth.resetPassword(req.body.token, req.body.password);
    clearCookie(res);
    await securityEvent(req, 'auth.password_reset', { level: 'info', user: { id: u.userId, name: u.name, email: u.email }, summary: `${u.name} reset their password (all sessions signed out)` });
    res.json({ data: { ok: true } });
  } catch (e) {
    if (e.code === 'invalid_token') await securityEvent(req, 'auth.password_reset_invalid', { summary: 'Invalid or expired password reset token used' });
    throw e;
  }
}

export async function sessions(req, res) {
  res.json({ data: await auth.listSessions(req.user.id, req.user.sid) });
}

export async function revokeSession(req, res) {
  if (!(await auth.revokeSession(req.user.id, req.valid.params.id))) throw new AppError(404, 'not_found', 'Session not found');
  await securityEvent(req, 'auth.session_revoked', { level: 'info', summary: `${req.user.name} signed out a session` });
  res.status(204).end();
}
