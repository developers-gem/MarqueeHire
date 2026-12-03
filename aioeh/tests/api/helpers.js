// Shared helpers for management-API tests.
import request from 'supertest';

export const A = (p) => `/api${p}`;
export const P = (p) => `/api/v1/public${p}`;
export const CSRF = { 'X-Requested-With': 'aioeh-admin' };
export const PASS = 'Correct-Horse-Battery-9';
export const SUPER = { email: 'super@test.local', password: 'Sup3r-Secret-Pass!' };

export function client(app) {
  const tokens = {};
  const login = async (email, password) => (await request(app).post(A('/auth/login')).set(CSRF).send({ email, password }).expect(200)).body.data.accessToken;
  const as = (who) => {
    const t = () => (who.startsWith('ey') ? who : tokens[who]);
    const auth = (r) => r.set('Authorization', `Bearer ${t()}`);
    return {
      get: (p) => auth(request(app).get(A(p))),
      post: (p, b) => auth(request(app).post(A(p))).send(b),
      put: (p, b) => auth(request(app).put(A(p))).send(b),
      patch: (p, b) => auth(request(app).patch(A(p))).send(b),
      del: (p) => auth(request(app).delete(A(p))),
      raw: (method, p) => auth(request(app)[method](A(p))),
    };
  };
  /** Signs in the seeded Super Admin and creates one user per default role. */
  async function setup(roles = ['administrator', 'editor', 'content_manager']) {
    tokens.super = await login(SUPER.email, SUPER.password);
    for (const role of roles) {
      const exists = (await as('super').get(`/users?q=${role}@test.local`)).body.data?.length;
      if (!exists) await as('super').post('/users', { name: `Test ${role}`, email: `${role}@test.local`, role, password: PASS, status: 'active' }).expect(201);
      tokens[role] = await login(`${role}@test.local`, PASS);
    }
  }
  return { tokens, login, as, setup };
}

export const strip = ({ id, _id, createdAt, updatedAt, createdBy, updatedBy, __v, ...rest }) => rest;
