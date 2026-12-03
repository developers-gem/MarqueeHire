// @ts-check
/**
 * Generates docs/MONGODB-SCHEMA.md from the Mongoose models (the code is the source of truth).
 *   npm run docs:schema
 * Lists every collection with its fields (type, required, default, enum, reference), indexes and relationships.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import '../src/server/models/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs/MONGODB-SCHEMA.md');

const GROUPS = {
  'Website content': ['Page', 'PageRevision', 'PageSection', 'Menu', 'Media', 'MediaUsage', 'Service', 'Product', 'ProductCategory', 'Gallery', 'Testimonial', 'BlogPost', 'FAQ', 'TeamMember', 'CaseStudy', 'Job', 'Form', 'Redirect', 'SEOSettings', 'WebsiteSettings'],
  'Identity & access': ['User', 'Role', 'Permission', 'RefreshToken', 'AuditLog'],
  'Sales & operations': ['Enquiry', 'Submission', 'Customer', 'Quote', 'Basket', 'Order', 'Payment', 'PaymentRequest', 'WebhookEvent', 'SandboxSession'],
  System: ['Counter', 'Outbox', 'NotFoundHit'],
};

const typeOf = (p) => {
  if (p.instance === 'Array') {
    const e = p.embeddedSchemaType || p.$embeddedSchemaType || p.caster;
    const inner = e?.instance || 'Mixed';
    if (p.schema) return 'Array<subdocument>';
    return `Array<${inner}>`;
  }
  if (p.instance === 'Embedded') return 'Subdocument';
  return p.instance || 'Mixed';
};
const refOf = (p) => p.options?.ref || (p.embeddedSchemaType || p.$embeddedSchemaType || p.caster)?.options?.ref || p.options?.type?.[0]?.ref || '';
const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function fieldRows(schema, prefix = '') {
  const rows = [];
  schema.eachPath((name, p) => {
    if (['__v'].includes(name)) return;
    const o = p.options || {};
    const enumVals = o.enum ? (Array.isArray(o.enum) ? o.enum : o.enum.values || []) : p.caster?.options?.enum || [];
    const def = typeof o.default === 'function' ? '(generated)' : o.default !== undefined ? JSON.stringify(o.default) : '';
    const notes = [
      o.unique && 'unique',
      o.index && 'indexed',
      o.select === false && 'hidden by default',
      o.maxlength && `max ${o.maxlength} chars`,
      o.match && 'pattern',
      o.min !== undefined && `min ${o.min}`,
    ].filter(Boolean).join(', ');
    rows.push(`| \`${prefix}${name}\` | ${typeOf(p)} | ${o.required ? 'yes' : ''} | ${cell(def).slice(0, 40)} | ${cell(enumVals.join(', ')).slice(0, 140)} | ${refOf(p) ? `→ ${refOf(p)}` : ''} | ${notes} |`);
    if (p.schema && prefix.split('.').length < 3) rows.push(...fieldRows(p.schema, `${prefix}${name}[].`));
  });
  return rows;
}

const lines = [
  '# MongoDB schema',
  '',
  '> **Generated** from the Mongoose models by `npm run docs:schema`. Do not edit by hand: change the model in `src/server/models/` and regenerate.',
  '> Run `npm run check:integrity` to verify every reference in a live database (see DATABASE.md).',
  '',
  'Conventions:',
  '- **Content** documents use readable string ids with a prefix (`prd_1427`, `m_ab12cd`, `page-home`), so migrated references stay stable.',
  '- **Operational** records (users, enquiries, orders, payments…) use ObjectIds.',
  '- Every content collection has `createdBy`, `updatedBy`, `createdAt` and `updatedAt`.',
  '- Publishable content keeps `status` (`draft`/`published`). Pages keep a separate `draft` and `published` snapshot and a `pagerevisions` history.',
  '- Money is stored in **integer cents** (`…Cents`), VAT rates as percentages.',
  '- `Mixed` fields (page blocks, menu items, settings groups) are validated by the shared Zod schemas in `src/shared/` (`blocks.js`, `cms.js`) before they are saved.',
  '',
  '## Relationships',
  '```',
  'ProductCategory 1─* Product (categories[])        Media 1─* everything with image/gallery/cover/photo/ogImage',
  'Page 1─* PageRevision (page)                      Media 1─* MediaUsage (where each file is used; blocks deletion)',
  'Role *─* Permission (permissions[])               User *─1 Role (role)            User 1─* RefreshToken (user, family = session)',
  'Customer 1─* Enquiry (customer) 1─* Quote (enquiry, customer)',
  'Customer 1─* Order (customerId) 1─* Payment (order) ; Order 0..1─1 Enquiry (enquiry, for items to be priced)',
  'PaymentRequest (order | quote | enquiry, customer) 1─0..1 Payment (paymentRequest / payment)',
  'Payment 1─* WebhookEvent (provider event id, dedupe)  Redirect (from → to: paths, one hop)  NotFoundHit (404 monitor)',
  '```',
  '',
];

const models = mongoose.modelNames();
const grouped = new Set(Object.values(GROUPS).flat());
const other = models.filter((m) => !grouped.has(m));
if (other.length) GROUPS.Other = other;

for (const [group, names] of Object.entries(GROUPS)) {
  lines.push(`## ${group}`, '');
  for (const name of names) {
    const Model = mongoose.models[name];
    if (!Model) continue;
    const s = Model.schema;
    lines.push(`### ${name} — collection \`${Model.collection.collectionName}\``, '');
    const doc = s.options?.collection ? '' : '';
    if (doc) lines.push(doc, '');
    lines.push('| Field | Type | Required | Default | Allowed values | References | Notes |', '|---|---|---|---|---|---|---|');
    lines.push(...fieldRows(s));
    const idx = s.indexes();
    if (idx.length) {
      lines.push('', '**Indexes:** ' + idx.map(([k, o]) => `\`${JSON.stringify(k)}\`${o?.unique ? ' unique' : ''}${o?.expireAfterSeconds !== undefined ? ` TTL ${Math.round(o.expireAfterSeconds / 86400) || o.expireAfterSeconds + 's'}${o.expireAfterSeconds >= 86400 ? ' days' : ''}` : ''}${o?.partialFilterExpression ? ' partial' : ''}`).join(' · '));
    }
    lines.push('');
  }
}
fs.writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`${path.relative(root, out)} written (${models.length} models)`);
