// @ts-check
import { resource } from '../lib/apiRouter.js';
import { authLimiter, csrfGuard } from '../middleware/security.js';
import * as c from '../controllers/auth.controller.js';
import { loginBody, forgotBody, resetBody, updateMeBody, sessionParams } from '../validation/auth.js';

const r = resource('/auth', { tag: 'Auth', description: 'Sign-in, refresh-token rotation, password reset and session management. Refresh token: httpOnly, Secure, SameSite=Strict cookie `aio_rt` scoped to /api/auth; access token: 15-minute JWT sent as `Authorization: Bearer`.' });

r.post('/login', { auth: 'public', csrf: true, summary: 'Sign in', description: 'Returns a 15-minute access token and sets the rotating refresh cookie. Requires header `X-Requested-With: aioeh-admin`. Accounts lock for 15 minutes after 5 failures.', body: loginBody, pre: [authLimiter, csrfGuard], responses: { 200: 'Signed in', 401: 'Invalid credentials', 423: 'Account locked' } }, c.login);
r.post('/refresh', { auth: 'public', csrf: true, summary: 'Rotate the refresh token and get a new access token', description: 'Uses the `aio_rt` cookie. Re-use of an already-rotated token revokes the whole session. (Covered by the general API rate limit; refresh tokens are 256-bit random values, so there is nothing to brute-force.)', pre: [csrfGuard], responses: { 200: 'New access token', 401: 'No/expired/reused session' } }, c.refresh);
r.post('/logout', { auth: 'public', csrf: true, summary: 'Sign out of this session', pre: [csrfGuard], responses: { 204: 'Signed out' } }, c.logout);
r.post('/logout-all', { auth: 'user', summary: 'Sign out of every session (revokes all refresh tokens and access tokens)', responses: { 204: 'Signed out everywhere' } }, c.logoutAll);
r.post('/forgot-password', { auth: 'public', summary: 'Request a password-reset email', description: 'Always returns 202 (no account enumeration). Token is single-use and expires (PASSWORD_RESET_MINUTES).', body: forgotBody, pre: [authLimiter], responses: { 202: 'Accepted' } }, c.forgotPassword);
r.post('/reset-password', { auth: 'public', summary: 'Set a new password with a reset token', description: 'Signs the user out of every session.', body: resetBody, pre: [authLimiter], responses: { 200: 'Password changed', 400: 'Invalid or expired token', 422: 'Weak password' } }, c.resetPassword);
r.get('/me', { auth: 'user', summary: 'Current user, role and permissions' }, c.me);
r.patch('/me', { auth: 'user', summary: 'Update own name or password', body: updateMeBody }, c.updateMe);
r.get('/sessions', { auth: 'user', summary: 'List my active sessions' }, c.sessions);
r.delete('/sessions/:id', { auth: 'user', summary: 'Sign out one of my sessions', params: sessionParams, responses: { 204: 'Revoked' } }, c.revokeSession);

export default r;
