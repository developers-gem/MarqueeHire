// @ts-check
import { z } from 'zod';
import { ALL_PERMISSIONS } from '#shared/cms';

export const userCreateBody = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200),
  role: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, 'Choose a role'),
  status: z.enum(['active', 'disabled']).default('active'),
  password: z.string().max(200),
});
export const userUpdateBody = userCreateBody.extend({ password: z.string().max(200).optional().or(z.literal('').transform(() => undefined)) });
export const roleBody = z.object({
  name: z.string().trim().min(2, 'Enter a role name').max(60),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.enum(/** @type {[string, ...string[]]} */ (ALL_PERMISSIONS))).max(ALL_PERMISSIONS.length).default([]),
});
export const roleParams = z.object({ id: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/) });
