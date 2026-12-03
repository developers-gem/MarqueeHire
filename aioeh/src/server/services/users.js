// @ts-check
/** User & role management rules (super-admin protection, password policy, session revocation). */
import { User, Role, Permission } from '../models/index.js';
import { AppError, notFound, unprocessable } from '../lib/errors.js';
import { hashPassword, checkNewPassword, revokeAll, publicUser } from './auth.js';
import { ALL_PERMISSIONS, MODULES } from '#shared/cms';
import { invalidate } from '../lib/cache.js';

const guardSuper = (actor, roleId) => {
  if (roleId === 'super_admin' && actor.role !== 'super_admin') throw new AppError(403, 'forbidden', 'Only a Super Admin can grant the Super Admin role');
};
const lastSuperAdmin = async (userId) => (await User.countDocuments({ role: 'super_admin', status: 'active', _id: { $ne: userId } })) === 0;
const checkPassword = async (pw, ctx, path = 'password') => { const p = await checkNewPassword(pw, ctx); if (p) throw unprocessable(p, [{ path, message: p }]); };
export const userView = (u, role) => { const p = publicUser(u, role); delete p.permissions; return { ...p, createdAt: u.createdAt, locked: Boolean(u.lockedUntil && u.lockedUntil > new Date()) }; };

export async function createUser(actor, data) {
  guardSuper(actor, data.role);
  if (!(await Role.exists({ _id: data.role }))) throw unprocessable('Unknown role', [{ path: 'role', message: 'Choose a role' }]);
  await checkPassword(data.password, data);
  if (await User.exists({ email: data.email })) throw unprocessable('Email in use', [{ path: 'email', message: 'A user with this email already exists' }]);
  const { password, ...rest } = data;
  return User.create({ ...rest, passwordHash: await hashPassword(password), passwordChangedAt: new Date(), createdBy: actor.id });
}

export async function updateUser(actor, id, data) {
  const u = await User.findById(id).select('+passwordHash');
  if (!u) throw notFound('User');
  if (u.role === 'super_admin' && actor.role !== 'super_admin') throw new AppError(403, 'forbidden', 'Only a Super Admin can edit a Super Admin');
  guardSuper(actor, data.role);
  if (!(await Role.exists({ _id: data.role }))) throw unprocessable('Unknown role', [{ path: 'role', message: 'Choose a role' }]);
  const demoting = u.role === 'super_admin' && (data.role !== 'super_admin' || data.status === 'disabled');
  if (demoting && (await lastSuperAdmin(u._id))) throw new AppError(400, 'last_super_admin', 'There must always be at least one active Super Admin');
  if (String(u._id) === actor.id && data.status === 'disabled') throw new AppError(400, 'self', 'You cannot disable your own account');
  if (data.email !== u.email && (await User.exists({ email: data.email, _id: { $ne: u._id } }))) throw unprocessable('Email in use', [{ path: 'email', message: 'A user with this email already exists' }]);
  const before = { name: u.name, email: u.email, role: u.role, status: u.status };
  const accessChanged = data.role !== u.role || data.status !== u.status;
  Object.assign(u, { name: data.name, email: data.email, role: data.role, status: data.status });
  if (data.password) {
    await checkPassword(data.password, data);
    u.passwordHash = await hashPassword(data.password);
    u.passwordChangedAt = new Date();
    u.lockedUntil = undefined;
    u.failedLogins = 0;
  }
  await u.save();
  if (accessChanged || data.password) await revokeAll(u._id, accessChanged ? 'access_changed' : 'password_set_by_admin');
  return { user: u, before, accessChanged, passwordChanged: Boolean(data.password) };
}

export async function deleteUser(actor, id) {
  const u = await User.findById(id);
  if (!u) throw notFound('User');
  if (String(u._id) === actor.id) throw new AppError(400, 'self', 'You cannot delete your own account');
  if (u.role === 'super_admin' && (actor.role !== 'super_admin' || (await lastSuperAdmin(u._id)))) throw new AppError(400, 'last_super_admin', 'This Super Admin cannot be deleted');
  await revokeAll(u._id, 'user_deleted');
  await u.deleteOne();
  return u;
}

export async function unlockUser(id) {
  const u = await User.findByIdAndUpdate(id, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } }, { returnDocument: 'after' }).lean();
  if (!u) throw notFound('User');
  return u;
}

// ---------------------------------------------------------------- roles
export const roleIdFrom = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^(\d)/, 'r_$1').slice(0, 40);

export async function createRole(data) {
  const id = roleIdFrom(data.name);
  if (id.length < 2 || (await Role.exists({ _id: id }))) throw unprocessable('Name in use', [{ path: 'name', message: 'A role with this name already exists' }]);
  return Role.create({ _id: id, ...data, system: false });
}

export async function updateRole(id, data) {
  const r = await Role.findById(id);
  if (!r) throw notFound('Role');
  if (r._id === 'super_admin' && new Set(data.permissions).size !== ALL_PERMISSIONS.length) throw new AppError(400, 'super_admin', 'The Super Admin role always has every permission');
  const before = [...r.permissions];
  Object.assign(r, data);
  await r.save();
  invalidate('role:');
  return { role: r, added: data.permissions.filter((p) => !before.includes(p)), removed: before.filter((p) => !data.permissions.includes(p)) };
}

export async function deleteRole(id) {
  const r = await Role.findById(id);
  if (!r) throw notFound('Role');
  if (r.system) throw new AppError(400, 'system_role', 'Built-in roles cannot be deleted');
  if (await User.exists({ role: r._id })) throw new AppError(409, 'in_use', 'Reassign users with this role first');
  await r.deleteOne();
  invalidate('role:');
  return r;
}

export const listPermissions = async () => {
  const perms = await Permission.find().sort({ module: 1 }).lean();
  return { permissions: perms.map((p) => ({ id: p._id, module: p.module, action: p.action, label: p.label, description: p.description })), modules: MODULES };
};
