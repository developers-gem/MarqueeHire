// @ts-check
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { config } from '../config.js';

const ISS = 'aioeh-api';
/** Short-lived access token for the admin API (Bearer). */
export const signAccess = (user, role, sid) => jwt.sign({ sub: String(user._id), role: role._id, tv: user.tokenVersion || 0, sid, typ: 'access' }, config.JWT_SECRET, { expiresIn: '15m', issuer: ISS, audience: 'admin', algorithm: 'HS256' });
export const verifyAccess = (t) => { const p = jwt.verify(t, config.JWT_SECRET, { issuer: ISS, audience: 'admin', algorithms: ['HS256'] }); if (p.typ !== 'access') throw new Error('bad token'); return p; };
/** Read-only preview token bound to one entity (draft rendering on the public site). */
export const signPreview = (type, id, ttl = '30m') => jwt.sign({ typ: 'preview', type, id }, config.JWT_SECRET, { expiresIn: ttl, issuer: ISS, audience: 'preview' });
export function verifyPreview(token, type) {
  try { const p = jwt.verify(String(token), config.JWT_SECRET, { issuer: ISS, audience: 'preview', algorithms: ['HS256'] }); return p.typ === 'preview' && p.type === type ? p : null; } catch { return null; }
}
/** Opaque refresh token (only its hash is stored). */
export const newOpaqueToken = () => crypto.randomBytes(32).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
