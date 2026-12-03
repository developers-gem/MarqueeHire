// @ts-check
import { z } from 'zod';

export const menuParams = z.object({ key: z.enum(['header', 'footer', 'legal']) });
export const menuBody = z.object({ items: z.array(z.any()).max(100) });
export const settingsParams = z.object({ group: z.string().regex(/^[a-z][a-zA-Z]{1,30}$/) });
export const formParams = z.object({ key: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/) });
export const lookupParams = z.object({ collection: z.enum(['products', 'categories', 'galleries', 'posts', 'team', 'caseStudies', 'faqGroups', 'forms', 'pages', 'services', 'customers', 'enquiries']) });
export const lookupQuery = z.object({ q: z.string().trim().max(60).optional() });

const field = z.object({
  name: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  type: z.enum(['text', 'email', 'tel', 'number', 'date', 'select', 'radio', 'checkbox', 'textarea', 'eircode', 'consent', 'hidden']),
  label: z.string().min(1).max(300), required: z.boolean().optional(), options: z.array(z.string().max(120)).max(50).optional(), placeholder: z.string().max(200).optional(), help: z.string().max(300).optional(),
  width: z.enum(['full', 'half']).optional(), autocomplete: z.string().max(40).optional(), validation: z.record(z.string(), z.any()).optional(), showIf: z.record(z.string(), z.any()).optional(),
});
export const formBody = z.object({
  name: z.string().trim().min(1).max(80), submitLabel: z.string().trim().min(1).max(40), successTitle: z.string().max(120), successMessage: z.string().max(500),
  notifyEmails: z.array(z.string().trim().email('Enter valid email addresses')).min(1, 'Add at least one recipient').max(10),
  autoresponder: z.string().max(60).optional(), retentionDays: z.coerce.number().int().min(30).max(3650),
  steps: z.array(z.object({ title: z.string().min(1).max(80), fields: z.array(field).min(1).max(40) })).min(1).max(6),
});

export const auditQuery = z.object({
  category: z.enum(['content', 'security', 'operations']).optional(),
  entityType: z.string().max(40).optional(), entityId: z.string().max(80).optional(), actor: z.string().max(40).optional(), action: z.string().max(60).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50),
});
