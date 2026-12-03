// @ts-check
import { User, Role } from '../models/index.js';
import * as users from '../services/users.js';
import { requestPasswordReset } from '../services/auth.js';
import { audit, diff } from '../services/audit.js';
import { securityEvent } from '../services/security.js';
import { notFound } from '../lib/errors.js';
import { paginate, searchFilter } from '../lib/listQuery.js';
import { MODULES, ACTIONS } from '#shared/cms';

export async function list(req, res) {
  const q = req.valid.query;
  const filter = { ...searchFilter(q.q, ['name', 'email']), ...(q.role ? { role: q.role } : {}), ...(q.status ? { status: q.status } : {}) };
  const roles = await Role.find().lean();
  res.json(await paginate(User, { filter, sort: q.sort, page: q.page, limit: q.limit, map: (u) => users.userView(u, roles.find((r) => r._id === u.role)) }));
}

/** Minimal list of active staff for "assign to" pickers (needs only enquiries.read). */
export async function staff(req, res) {
  const list = await User.find({ status: 'active' }, { name: 1, email: 1, role: 1 }).sort({ name: 1 }).lean();
  res.json({ data: list.map((u) => ({ id: String(u._id), name: u.name, email: u.email })) });
}

export async function get(req, res) {
  const u = await User.findById(req.valid.params.id).lean();
  if (!u) throw notFound('User');
  res.json({ data: users.userView(u, await Role.findById(u.role).lean()) });
}

export async function create(req, res) {
  const u = await users.createUser(req.user, req.body);
  await securityEvent(req, 'users.created', { level: 'info', summary: `User ${u.email} created with role ${u.role}` });
  res.status(201).json({ data: { id: String(u._id), name: u.name, email: u.email, role: u.role, status: u.status } });
}

export async function update(req, res) {
  const { user: u, before, accessChanged, passwordChanged } = await users.updateUser(req.user, req.valid.params.id, req.body);
  const after = { name: u.name, email: u.email, role: u.role, status: u.status, ...(passwordChanged ? { password: 'changed' } : {}) };
  if (accessChanged || passwordChanged) await securityEvent(req, 'users.access_changed', { level: 'info', summary: `User ${u.email}: ${[accessChanged && `role/status → ${u.role}/${u.status}`, passwordChanged && 'password set by admin'].filter(Boolean).join(', ')} (signed out everywhere)`, details: diff(before, after) });
  else await audit(req, 'users.updated', 'users', u._id, `User ${u.email} updated`, diff(before, after));
  res.json({ data: { id: String(u._id), name: u.name, email: u.email, role: u.role, status: u.status } });
}

export async function remove(req, res) {
  const u = await users.deleteUser(req.user, req.valid.params.id);
  await securityEvent(req, 'users.deleted', { level: 'info', summary: `User ${u.email} deleted` });
  res.status(204).end();
}

export async function sendReset(req, res) {
  const u = await User.findById(req.valid.params.id).lean();
  if (!u) throw notFound('User');
  const r = await requestPasswordReset(u.email, { ip: req.ip });
  await securityEvent(req, 'users.reset_sent', { level: 'info', summary: `Password reset email ${r.sent ? 'sent' : 'not sent (throttled or inactive)'} to ${u.email}` });
  res.status(202).json({ data: { sent: r.sent } });
}

export async function unlock(req, res) {
  const u = await users.unlockUser(req.valid.params.id);
  await securityEvent(req, 'users.unlocked', { level: 'info', summary: `Account ${u.email} unlocked` });
  res.json({ data: { ok: true } });
}

// ---------------------------------------------------------------- roles & permissions
export async function listRoles(req, res) {
  const [roles, counts] = await Promise.all([Role.find().sort({ system: -1, name: 1 }).lean(), User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }])]);
  res.json({ data: roles.map((r) => ({ id: r._id, name: r.name, description: r.description, permissions: r.permissions, system: r.system, users: counts.find((c) => c._id === r._id)?.n || 0 })), meta: { modules: MODULES, actions: ACTIONS } });
}
export async function getRole(req, res) {
  const r = await Role.findById(req.valid.params.id).lean();
  if (!r) throw notFound('Role');
  res.json({ data: { id: r._id, name: r.name, description: r.description, permissions: r.permissions, system: r.system } });
}
export async function createRole(req, res) {
  const r = await users.createRole(req.body);
  await securityEvent(req, 'roles.created', { level: 'info', summary: `Role “${r.name}” created with ${r.permissions.length} permissions` });
  res.status(201).json({ data: { id: r._id, name: r.name, description: r.description, permissions: r.permissions, system: false } });
}
export async function updateRole(req, res) {
  const { role: r, added, removed } = await users.updateRole(req.valid.params.id, req.body);
  await securityEvent(req, 'roles.updated', { level: 'info', summary: `Role “${r.name}” permissions changed (+${added.length} / −${removed.length})`, details: { added, removed } });
  res.json({ data: { id: r._id, name: r.name, description: r.description, permissions: r.permissions, system: r.system } });
}
export async function deleteRole(req, res) {
  const r = await users.deleteRole(req.valid.params.id);
  await securityEvent(req, 'roles.deleted', { level: 'info', summary: `Role “${r.name}” deleted` });
  res.status(204).end();
}
export async function permissions(req, res) {
  res.json({ data: await users.listPermissions() });
}
