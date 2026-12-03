// @ts-check
import { z } from 'zod';
import { seoSchema } from '#shared/cms';

export const TEMPLATES = ['landing', 'standard', 'collection', 'legal', 'catalogue', 'utility'];
/** Envelope only — every section is validated against its own schema by validateBlocks() in the pages service. */
export const pageBody = z.object({
  title: z.string().trim().min(1, 'Title is required').max(140),
  path: z.string().trim().max(200),
  template: z.enum(TEMPLATES).default('standard'),
  blocks: z.array(z.record(z.string(), z.any())).max(60).default([]),
  footerBlocks: z.array(z.record(z.string(), z.any())).max(20).default([]),
  seo: seoSchema,
  expectedUpdatedAt: z.string().datetime().optional(),
});
export const pageParams = z.object({ id: z.string().regex(/^page_[a-z0-9]+$|^[a-z0-9-]{1,60}$/) });
export const revisionParams = pageParams.extend({ rev: z.string().regex(/^[a-f0-9]{24}$/) });
export const publishBody = z.object({ note: z.string().trim().max(200).optional() });

export const sectionBody = z.object({
  name: z.string().trim().min(1, 'Name the section').max(120),
  description: z.string().trim().max(300).optional(),
  category: z.string().trim().max(40).default('general'),
  section: z.object({ type: z.string().max(40), data: z.record(z.string(), z.any()).default({}), settings: z.record(z.string(), z.any()).default({}) }),
});
export const sectionParams = z.object({ id: z.string().regex(/^sec_[a-z0-9]+$/) });
