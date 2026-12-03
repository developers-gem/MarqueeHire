// Authentication: login, CSRF, cookie flags, refresh rotation + reuse detection, lockout, sessions,
// logout / logout-all, forgot + reset password, token revocation on access changes.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { A, CSRF, PASS, SUPER, client } from './helpers.js';

let app, M, c;
before(async () => { ({ app, M } = await startStack()); c = client(app); await c.setup(['editor']); });
after(stopStack);
const cookieOf = (res) => res.headers['set-cookie']?.find((x) => x.startsWith('aio_rt='));
const signIn = (email, password) => request(app).post(A('/auth/login')).set(CSRF).send({ email, password });

describe('login', () => {
  test('returns an access token and a hardened refresh cookie', async () => {
    const r = await signIn(SUPER.email, SUPER.password).expect(200);
    assert.ok(r.body.data.accessToken.split('.').length === 3, 'JWT');
    assert.equal(r.body.data.user.role, 'super_admin');
    assert.equal(r.body.data.user.passwordHash, undefined);
    const ck = cookieOf(r);
    assert.match(ck, /HttpOnly/i);
    assert.match(ck, /SameSite=Strict/i);
    assert.match(ck, /Path=\/api\/auth/);
    assert.doesNotMatch(r.text, /aio_rt=|refreshToken/, 'refresh token never in the body');
    const stored = await M.RefreshToken.findOne().sort({ createdAt: -1 }).lean();
    assert.equal(stored.tokenHash.length, 64, 'only the SHA-256 hash is stored');
    assert.ok(!ck.includes(stored.tokenHash));
  });
  test('requires the CSRF header and an allowed Origin', async () => {
    await request(app).post(A('/auth/login')).send(SUPER).expect(403);
    await request(app).post(A('/auth/login')).set(CSRF).set('Origin', 'https://evil.example').send(SUPER).expect(403);
  });
  test('generic error for unknown email and wrong password (no enumeration)', async () => {
    const a = await signIn('nobody@test.local', 'whatever-123456').expect(401);
    const b = await signIn(SUPER.email, 'wrong-password-123').expect(401);
    assert.equal(a.body.error.message, b.body.error.message);
  });
  test('rejects operator injection in credentials', async () => {
    await request(app).post(A('/auth/login')).set(CSRF).send({ email: { $ne: null }, password: { $ne: null } }).expect((r) => assert.ok([401, 422].includes(r.status)));
  });
  test('locks the account after 5 failures, logs a security alert, and an admin can unlock', async () => {
    await c.as('super').post('/users', { name: 'Lock Me', email: 'lock@test.local', role: 'editor', password: PASS }).expect(201);
    for (let i = 0; i < 5; i++) await signIn('lock@test.local', 'nope-nope-nope-1').expect(401);
    await signIn('lock@test.local', PASS).expect(423);
    assert.ok(await M.AuditLog.exists({ category: 'security', action: 'auth.account_locked' }));
    const u = await M.User.findOne({ email: 'lock@test.local' }).lean();
    await c.as('super').post(`/users/${u._id}/unlock`).expect(200);
    await signIn('lock@test.local', PASS).expect(200);
  });
  test('disabled users cannot sign in', async () => {
    const u = await M.User.findOne({ email: 'lock@test.local' }).lean();
    await c.as('super').put(`/users/${u._id}`, { name: 'Lock Me', email: 'lock@test.local', role: 'editor', status: 'disabled' }).expect(200);
    await signIn('lock@test.local', PASS).expect(401);
  });
});

describe('refresh tokens & sessions', () => {
  test('rotation issues a new cookie; reusing the old one revokes the session', async () => {
    const r = await signIn('editor@test.local', PASS).expect(200);
    const first = cookieOf(r).split(';')[0];
    const r2 = await request(app).post(A('/auth/refresh')).set(CSRF).set('Cookie', first).expect(200);
    const second = cookieOf(r2).split(';')[0];
    assert.notEqual(first, second);
    await request(app).post(A('/auth/refresh')).set(CSRF).set('Cookie', first).expect(401);
    await request(app).post(A('/auth/refresh')).set(CSRF).set('Cookie', second).expect(401);
    assert.ok(await M.AuditLog.exists({ action: 'auth.token_reuse', level: 'alert' }));
  });
  test('refresh without CSRF header is refused', async () => {
    const r = await signIn('editor@test.local', PASS).expect(200);
    await request(app).post(A('/auth/refresh')).set('Cookie', cookieOf(r).split(';')[0]).expect(403);
  });
  test('sessions can be listed and revoked individually; a revoked session’s access token stops working at once', async () => {
    const one = await signIn('editor@test.local', PASS).expect(200);
    const two = await signIn('editor@test.local', PASS).expect(200);
    const list = (await c.as(one.body.data.accessToken).get('/auth/sessions').expect(200)).body.data;
    assert.ok(list.length >= 2);
    assert.ok(list.find((s) => s.current), 'current session flagged');
    const twoId = (await c.as(two.body.data.accessToken).get('/auth/sessions').expect(200)).body.data.find((s) => s.current).id;
    await c.as(one.body.data.accessToken).del(`/auth/sessions/${twoId}`).expect(204);
    const after = (await c.as(one.body.data.accessToken).get('/auth/sessions').expect(200)).body.data;
    assert.ok(!after.some((s) => s.id === twoId));
    // not at its 15-minute expiry — immediately
    const r = await c.as(two.body.data.accessToken).get('/auth/me').expect(401);
    assert.equal(r.body.error.code, 'session_revoked');
    await c.as(one.body.data.accessToken).get('/auth/me').expect(200);
  });
  test('logout revokes the refresh token; logout-all revokes access tokens too', async () => {
    const r = await signIn('editor@test.local', PASS).expect(200);
    const ck = cookieOf(r).split(';')[0];
    await request(app).post(A('/auth/logout')).set(CSRF).set('Cookie', ck).expect(204);
    await request(app).post(A('/auth/refresh')).set(CSRF).set('Cookie', ck).expect(401);
    const t = (await signIn('editor@test.local', PASS).expect(200)).body.data.accessToken;
    await c.as(t).get('/auth/me').expect(200);
    await c.as(t).post('/auth/logout-all').expect(204);
    await c.as(t).get('/auth/me').expect(401);
  });
  test('expired / forged / wrong-algorithm tokens are rejected', async () => {
    const forged = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: 'x', typ: 'access' })).toString('base64url') + '.';
    await c.as(forged).get('/auth/me').expect(401);
    await c.as('ey.invalid.token').get('/auth/me').expect(401);
  });
});

describe('password reset', () => {
  const lastLink = async (to) => (await M.Outbox.findOne({ to, template: 'password-reset' }).sort({ createdAt: -1 }).lean())?.data?.link;

  test('always returns 202 and never reveals whether the account exists', async () => {
    const a = await request(app).post(A('/auth/forgot-password')).send({ email: 'nobody@test.local' }).expect(202);
    const b = await request(app).post(A('/auth/forgot-password')).send({ email: 'editor@test.local' }).expect(202);
    assert.equal(a.body.data.message, b.body.data.message);
    assert.equal(await lastLink('nobody@test.local'), undefined);
    assert.match(await lastLink('editor@test.local'), /\/reset-password\?token=/);
  });
  test('the token is stored hashed, single-use, and signs the user out everywhere', async () => {
    const token = decodeURIComponent((await lastLink('editor@test.local')).split('token=')[1]);
    const u = await M.User.findOne({ email: 'editor@test.local' }).select('+passwordReset').lean();
    assert.notEqual(u.passwordReset.tokenHash, token);
    const before = (await signIn('editor@test.local', PASS).expect(200)).body.data.accessToken;
    await request(app).post(A('/auth/reset-password')).send({ token, password: 'short' }).expect(422);
    await request(app).post(A('/auth/reset-password')).send({ token, password: 'A-Brand-New-Password-7' }).expect(200);
    await request(app).post(A('/auth/reset-password')).send({ token, password: 'Another-New-Password-8' }).expect(400);
    await c.as(before).get('/auth/me').expect(401);
    await signIn('editor@test.local', PASS).expect(401);
    await signIn('editor@test.local', 'A-Brand-New-Password-7').expect(200);
    assert.ok(await M.AuditLog.exists({ action: 'auth.password_reset' }));
  });
  test('expired tokens are refused', async () => {
    await M.User.updateOne({ email: 'editor@test.local' }, { $unset: { 'passwordReset.requestedAt': 1 } });
    await request(app).post(A('/auth/forgot-password')).send({ email: 'editor@test.local' }).expect(202);
    const token = decodeURIComponent((await lastLink('editor@test.local')).split('token=')[1]);
    await M.User.updateOne({ email: 'editor@test.local' }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 1000) } });
    await request(app).post(A('/auth/reset-password')).send({ token, password: 'Yet-Another-Password-9' }).expect(400);
  });
  test('admins can send a reset link to a user', async () => {
    const u = await M.User.findOne({ email: 'editor@test.local' }).lean();
    await M.User.updateOne({ _id: u._id }, { $unset: { 'passwordReset.requestedAt': 1 } });
    const r = await c.as('super').post(`/users/${u._id}/send-password-reset`).expect(202);
    assert.equal(r.body.data.sent, true);
  });
});

describe('profile', () => {
  test('password change requires the current password and revokes sessions', async () => {
    const t = (await signIn('editor@test.local', 'A-Brand-New-Password-7').expect(200)).body.data.accessToken;
    await c.as(t).patch('/auth/me', { newPassword: 'Changed-Password-1234', currentPassword: 'wrong' }).expect(422);
    const r = await c.as(t).patch('/auth/me', { newPassword: 'Changed-Password-1234', currentPassword: 'A-Brand-New-Password-7' }).expect(200);
    assert.equal(r.body.data.reauthenticate, true);
    await c.as(t).get('/auth/me').expect(401);
  });
  test('unknown fields are rejected (cannot self-assign a role)', async () => {
    const t = (await signIn('editor@test.local', 'Changed-Password-1234').expect(200)).body.data.accessToken;
    await c.as(t).patch('/auth/me', { role: 'super_admin' }).expect(422);
    assert.equal((await c.as(t).get('/auth/me').expect(200)).body.data.role, 'editor');
  });
});
