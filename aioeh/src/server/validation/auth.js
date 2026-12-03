// @ts-check
import { z } from 'zod';

export const loginBody = z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(1).max(200) });
export const forgotBody = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200) });
export const resetBody = z.object({ token: z.string().min(20).max(200), password: z.string().min(1).max(200) });
export const updateMeBody = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().max(200).optional(),
}).strict();
export const sessionParams = z.object({ id: z.string().uuid() });
