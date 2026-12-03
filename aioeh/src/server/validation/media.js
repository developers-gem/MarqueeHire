// @ts-check
import { z } from 'zod';

export const mediaParams = z.object({ id: z.string().regex(/^m_[a-z0-9]+$|^[a-z0-9_-]{1,80}$/i) });
export const mediaListQuery = z.object({
  q: z.string().trim().max(80).optional(), kind: z.enum(['image', 'video', 'external-video', 'document']).optional(), folder: z.string().max(60).optional(),
  unused: z.enum(['true']).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(120).default(48),
  sort: z.enum(['newest', 'oldest', 'largest', 'name']).default('newest'),
});
export const uploadBody = z.object({ folder: z.string().max(60).optional() });
export const externalBody = z.object({ url: z.string().url('Enter a valid URL').max(500), title: z.string().trim().max(120).optional(), folder: z.string().max(60).optional() });
export const mediaPatchBody = z.object({
  alt: z.string().trim().max(250).optional(), title: z.string().trim().max(160).optional(), description: z.string().trim().max(1000).optional(),
  folder: z.string().max(60).optional(), tags: z.array(z.string().trim().max(40)).max(20).optional(),
  focal: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).nullable().optional(),
}).strict();
