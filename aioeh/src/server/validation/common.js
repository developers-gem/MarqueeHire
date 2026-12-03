// @ts-check
import { z } from 'zod';

export const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');
export const contentId = z.string().regex(/^[a-z]+_[a-z0-9]+$|^[a-z0-9_-]{1,60}$/i, 'Invalid id').max(80);
export const idParams = z.object({ id: objectId });
export const contentIdParams = z.object({ id: contentId });
export const keyParams = (keys) => z.object({ key: z.enum(keys) });
export const noteBody = z.object({ text: z.string().trim().min(1, 'Write a note').max(4000) });
export const passwordField = z.string().min(1).max(200);
