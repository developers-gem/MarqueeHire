// @ts-check
import { z } from 'zod';
import { resource } from '../lib/apiRouter.js';
import * as c from '../controllers/users.controller.js';
import { idParams } from '../validation/common.js';
import { userCreateBody, userUpdateBody, roleBody, roleParams } from '../validation/users.js';
import { listQuery } from '../lib/listQuery.js';

export const users = resource('/users', { tag: 'Users', description: 'CMS user accounts. Only a Super Admin can create or edit Super Admins; the last active Super Admin is protected. Role, status or password changes sign the user out everywhere.' });
const userList = listQuery({ sort: ['name', 'email', 'createdAt', 'lastLoginAt'], defaultSort: 'name', filters: { role: z.string().max(40), status: z.enum(['active', 'disabled']) } });
users.get('/', { auth: 'users.read', summary: 'List users', query: userList }, c.list);
users.get('/staff', { auth: 'enquiries.read', summary: 'Active staff (for assignment pickers)' }, c.staff);
users.get('/:id', { auth: 'users.read', summary: 'Get a user', params: idParams }, c.get);
users.post('/', { auth: 'users.write', summary: 'Create a user', body: userCreateBody, responses: { 201: 'Created', 422: 'Validation error' } }, c.create);
users.put('/:id', { auth: 'users.write', summary: 'Update a user (role/status/password changes revoke their sessions)', params: idParams, body: userUpdateBody }, c.update);
users.post('/:id/send-password-reset', { auth: 'users.write', summary: 'Email the user a password-reset link', params: idParams, responses: { 202: 'Accepted' } }, c.sendReset);
users.post('/:id/unlock', { auth: 'users.write', summary: 'Clear a sign-in lockout', params: idParams }, c.unlock);
users.delete('/:id', { auth: 'users.delete', summary: 'Delete a user', params: idParams, responses: { 204: 'Deleted' } }, c.remove);

export const roles = resource('/roles', { tag: 'Roles & permissions', description: 'Roles are sets of permissions (`module.action`). Only roles.write holders (Super Admin by default) can change them.' });
roles.get('/', { auth: 'roles.read', summary: 'List roles with user counts' }, c.listRoles);
roles.get('/:id', { auth: 'roles.read', summary: 'Get a role', params: roleParams }, c.getRole);
roles.post('/', { auth: 'roles.write', summary: 'Create a custom role', body: roleBody }, c.createRole);
roles.put('/:id', { auth: 'roles.write', summary: 'Update a role’s name and permissions', params: roleParams, body: roleBody }, c.updateRole);
roles.delete('/:id', { auth: 'roles.delete', summary: 'Delete a custom role (not if assigned)', params: roleParams, responses: { 204: 'Deleted' } }, c.deleteRole);

export const permissions = resource('/permissions', { tag: 'Roles & permissions' });
permissions.get('/', { auth: 'roles.read', summary: 'Permission catalogue' }, c.permissions);
