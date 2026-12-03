// @ts-check
import argon2 from 'argon2';
import crypto from 'node:crypto';
import { User, Role, RefreshToken } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { signAccess, newOpaqueToken, sha256 } from '../lib/tokens.js';
import { config } from '../config.js';
import { sendEmail } from './email.js';

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const REFRESH_DAYS = 14;
const ARGON = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 };
const DUMMY_HASH = await argon2.hash('timing-equaliser', ARGON);

export const hashPassword = (pw) => argon2.hash(pw, ARGON);
// NIST SP 800-63B: length over composition rules, and refuse common, repetitive and context-specific passwords.
const COMMON = ['password', 'passw0rd', '123456', '1234567890', 'qwerty', 'qwertyuiop', 'letmein', 'welcome', 'iloveyou', 'admin', 'administrator', 'abc123', 'football', 'monkey', 'dragon', 'sunshine', 'princess', 'trustno1', 'changeme', 'secret', 'login', 'master', 'superman', 'baseball', 'starwars', 'whatever', 'freedom', 'shadow', 'michael', 'ireland', 'dublin', 'wexford'];
const CONTEXT = ['marquee', 'marqueehire', 'allinone', 'allinoneeventhire', 'eventhire', 'aioeh', 'aio'];
const squash = (x) => String(x).toLowerCase().replace(/@/g, 'a').replace(/\$/g, 's').replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/[^a-z0-9]/g, '');
/** @param {string} pw @param {{ email?: string, name?: string }} [ctx] */
export function passwordProblem(pw, ctx = {}) {
  if (typeof pw !== 'string' || pw.length < 12) return 'Use at least 12 characters';
  if (pw.length > 200) return 'Password is too long';
  if (/^(.)\1+$/.test(pw) || /^(.{1,3})\1{3,}$/.test(pw)) return 'Choose a less predictable password';
  if (/^(0123456789|1234567890|abcdefghij|qwertyuiop)/i.test(pw)) return 'Choose a less predictable password';
  // strip the "base word + digits/symbols" pattern people use to pass length rules (e.g. Password2024!)
  const core = squash(pw.toLowerCase().replace(/[^a-z]+$/, ''));
  if (COMMON.some((w) => core === squash(w) || core === `${squash(w)}${squash(w)}`)) return 'This password is too common — choose another';
  const personal = [ctx.email?.split('@')[0], ...(ctx.name || '').split(/\s+/)].filter((x) => x && x.length >= 3).map(squash);
  if ([...CONTEXT, ...personal].some((w) => core === w || (core.startsWith(w) && core.length - w.length < 4))) return 'Don’t base your password on your name, email or the company name';
  return null;
}

/**
 * Optional (PASSWORD_BREACH_CHECK=true): refuse passwords seen in public breaches via the Have I Been Pwned range API.
 * k-anonymity: only the first 5 hex characters of the SHA-1 leave the server. Fails open if the service is unreachable.
 */
export async function passwordBreached(pw) {
  if (config.PASSWORD_BREACH_CHECK !== 'true') return false;
  const hash = crypto.createHash('sha1').update(pw).digest('hex').toUpperCase();
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) return false;
    return (await r.text()).split('\n').some((l) => { const [suffix, n] = l.trim().split(':'); return suffix === hash.slice(5) && Number(n) > 0; });
  } catch { return false; }
}
/** Full check used by every password-setting path. */
export async function checkNewPassword(pw, ctx) {
  const p = passwordProblem(pw, ctx);
  if (p) return p;
  if (await passwordBreached(pw)) return 'This password has appeared in a data breach — choose another';
  return null;
}

export const publicUser = (u, role) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, roleName: role?.name, permissions: role?.permissions || [], status: u.status, lastLoginAt: u.lastLoginAt });

async function issue(user, { family, ip, userAgent } = {}) {
  const role = await Role.findById(user.role).lean();
  if (!role) throw new AppError(403, 'no_role', 'Your account has no valid role');
  const refresh = newOpaqueToken();
  const sid = family || crypto.randomUUID();
  await RefreshToken.create({ user: user._id, tokenHash: sha256(refresh), family: sid, expiresAt: new Date(Date.now() + REFRESH_DAYS * 86400_000), ip, userAgent: userAgent?.slice(0, 200) });
  return { accessToken: signAccess(user, role, sid), refreshToken: refresh, user: publicUser(user, role), sid };
}

/** Generic errors only (no account enumeration); progressive lockout. */
export async function login(email, password, meta = {}) {
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() }).select('+passwordHash');
  if (!user) {
    await argon2.verify(DUMMY_HASH, String(password || '')).catch(() => {});
    throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect');
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new AppError(423, 'locked', `Too many attempts. Try again after ${user.lockedUntil.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })}.`);
  const ok = await argon2.verify(user.passwordHash, String(password || '')).catch(() => false);
  if (!ok || user.status !== 'active') {
    if (!ok) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= MAX_FAILS) { user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60_000); user.failedLogins = 0; }
      await user.save();
    }
    throw Object.assign(new AppError(401, 'invalid_credentials', 'Email or password is incorrect'), { locked: Boolean(user.lockedUntil && user.lockedUntil > new Date()), userId: String(user._id), disabled: ok && user.status !== 'active' });
  }
  user.failedLogins = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  user.lastLoginIp = meta.ip;
  await user.save();
  return issue(user, meta);
}

/** Rotation with reuse detection: presenting an already-rotated token revokes the whole session family. */
export async function refresh(token, meta = {}) {
  if (!token) throw new AppError(401, 'no_session', 'Please sign in');
  const rec = await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (!rec || rec.expiresAt < new Date()) throw new AppError(401, 'no_session', 'Your session has expired — please sign in');
  if (rec.revokedAt) {
    // a rotated (or revoked) token was presented again: assume theft and end the whole session
    if (rec.replacedBy) await RefreshToken.updateMany({ family: rec.family, revokedAt: null }, { revokedAt: new Date(), revokedReason: 'reuse_detected' });
    throw Object.assign(new AppError(401, rec.replacedBy ? 'token_reuse' : 'no_session', rec.replacedBy ? 'Session ended for security reasons — please sign in again' : 'Your session has ended — please sign in'), { reuse: Boolean(rec.replacedBy), userId: String(rec.user) });
  }
  const user = await User.findById(rec.user);
  if (!user || user.status !== 'active') throw new AppError(401, 'no_session', 'Please sign in');
  const next = await issue(user, { family: rec.family, ...meta });
  rec.revokedAt = new Date();
  rec.revokedReason = 'rotated';
  rec.replacedBy = sha256(next.refreshToken);
  await rec.save();
  return next;
}

export async function logout(token) {
  if (!token) return;
  const rec = await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (rec) await RefreshToken.updateMany({ family: rec.family, revokedAt: null }, { revokedAt: new Date(), revokedReason: 'logout' });
  return rec ? String(rec.user) : null;
}

/** Revoke every session of a user (password change, role change, disable). */
export async function revokeAll(userId, reason = 'revoked') {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date(), revokedReason: reason });
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
}

// ---------------------------------------------------------------- sessions (one per refresh-token family)
export async function listSessions(userId, currentSid) {
  const live = await RefreshToken.find({ user: userId, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ updatedAt: -1 }).lean();
  const first = await RefreshToken.aggregate([{ $match: { family: { $in: live.map((r) => r.family) } } }, { $group: { _id: '$family', startedAt: { $min: '$createdAt' } } }]);
  const started = new Map(first.map((f) => [f._id, f.startedAt]));
  return live.map((r) => ({ id: r.family, current: r.family === currentSid, startedAt: started.get(r.family), lastActiveAt: r.createdAt, expiresAt: r.expiresAt, ip: r.ip, userAgent: r.userAgent }));
}
export async function revokeSession(userId, sid) {
  const r = await RefreshToken.updateMany({ user: userId, family: sid, revokedAt: null }, { revokedAt: new Date(), revokedReason: 'session_revoked' });
  return r.modifiedCount > 0;
}

// ---------------------------------------------------------------- password reset
/**
 * Always resolves the same way whether or not the email exists (no account enumeration).
 * The emailed token is random (256-bit); only its SHA-256 hash is stored, it expires, and it is single-use.
 */
export async function requestPasswordReset(email, meta = {}) {
  const user = await User.findOne({ email: String(email).toLowerCase().trim(), status: 'active' }).select('+passwordReset');
  if (!user) return { sent: false };
  // throttle: at most one email per 2 minutes per account
  if (user.passwordReset?.requestedAt && Date.now() - new Date(user.passwordReset.requestedAt).getTime() < 120_000) return { sent: false, throttled: true, userId: String(user._id) };
  const token = newOpaqueToken();
  user.passwordReset = { tokenHash: sha256(token), expiresAt: new Date(Date.now() + config.PASSWORD_RESET_MINUTES * 60_000), requestedAt: new Date(), requestIp: meta.ip };
  await user.save();
  const link = `${config.adminUrl}/reset-password?token=${encodeURIComponent(token)}`;
  await sendEmail({ to: user.email, template: 'password-reset', subject: 'Reset your All in One Event Hire CMS password', data: { name: user.name, link, minutes: config.PASSWORD_RESET_MINUTES } });
  return { sent: true, userId: String(user._id) };
}

export async function resetPassword(token, password) {
  const user = await User.findOne({ 'passwordReset.tokenHash': sha256(token) }).select('+passwordReset +passwordHash');
  if (!user || !user.passwordReset?.expiresAt || user.passwordReset.expiresAt < new Date() || user.status !== 'active') throw new AppError(400, 'invalid_token', 'This reset link is invalid or has expired. Please request a new one.');
  const problem = await checkNewPassword(password, { email: user.email, name: user.name });
  if (problem) throw new AppError(422, 'validation_failed', problem, [{ path: 'password', message: problem }]);
  user.passwordHash = await hashPassword(password);
  user.passwordChangedAt = new Date();
  user.passwordReset = undefined;
  user.failedLogins = 0;
  user.lockedUntil = undefined;
  await user.save();
  await revokeAll(user._id, 'password_reset');
  return { userId: String(user._id), name: user.name, email: user.email };
}
