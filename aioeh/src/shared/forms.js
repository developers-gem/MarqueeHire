// @ts-check
/**
 * CMS form definitions -> Zod schemas.
 * The same definition validates on the client (React Hook Form) and on the API,
 * so editors can add/remove fields in the CMS without frontend redevelopment.
 */
import { z } from './zod-config.js';

/**
 * @typedef {Object} FormField
 * @property {string} name
 * @property {'text'|'email'|'tel'|'number'|'date'|'select'|'radio'|'checkbox'|'textarea'|'eircode'|'consent'|'hidden'} type
 * @property {string} label
 * @property {boolean} [required]
 * @property {string[]} [options]
 * @property {{min?: number, max?: number, pattern?: string, message?: string}} [validation]
 * @property {{field: string, equals?: string|boolean, notEquals?: string}} [showIf]
 * @property {string} [placeholder]
 * @property {string} [help]
 * @property {'full'|'half'} [width]
 * @property {string} [autocomplete]
 */

export const EIRCODE_RE = /^(?:[AC-FHKNPRTV-Y]\d{2}|D6W)\s?[0-9AC-FHKNPRTV-Y]{4}$/i;
export const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;

/** @param {FormField} field @param {Record<string, unknown>} values */
export function isFieldVisible(field, values) {
  if (!field.showIf) return true;
  const v = values?.[field.showIf.field];
  if ('equals' in field.showIf) return v === field.showIf.equals;
  if ('notEquals' in field.showIf) return v !== field.showIf.notEquals;
  return Boolean(v);
}

/** @param {FormField} f */
function fieldSchema(f) {
  const msg = f.validation?.message;
  const req = `${f.label} is required`;
  /** @type {z.ZodType} */
  let s;
  switch (f.type) {
    case 'email':
      s = z.string().trim().email(msg || 'Enter a valid email address');
      break;
    case 'tel':
      s = z.string().trim().regex(PHONE_RE, msg || 'Enter a valid phone number');
      break;
    case 'eircode':
      s = z.string().trim().regex(EIRCODE_RE, msg || 'Enter a valid Eircode, e.g. Y35 XXXX');
      break;
    case 'number': {
      let n = z.coerce.number({ message: msg || `${f.label} must be a number` });
      if (f.validation?.min != null) n = n.min(f.validation.min, `Minimum is ${f.validation.min}`);
      if (f.validation?.max != null) n = n.max(f.validation.max, `Maximum is ${f.validation.max}`);
      const empty = (v) => v === '' || v === null || v === undefined;
      return f.required
        ? z.any().superRefine((v, ctx) => {
            if (empty(v)) return void ctx.addIssue({ code: 'custom', message: req });
            const r = n.safeParse(v);
            if (!r.success) ctx.addIssue({ code: 'custom', message: r.error.issues[0].message });
          })
        : z.any().superRefine((v, ctx) => {
            if (empty(v)) return;
            const r = n.safeParse(v);
            if (!r.success) ctx.addIssue({ code: 'custom', message: r.error.issues[0].message });
          });
    }
    case 'date':
      s = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg || 'Choose a date');
      break;
    case 'select':
    case 'radio':
      s = f.options?.length ? z.enum(/** @type {[string, ...string[]]} */ (f.options), { message: msg || `Choose ${f.label.toLowerCase()}` }) : z.string();
      break;
    case 'checkbox':
      return f.required ? z.literal(true, { message: msg || req }) : z.boolean().optional();
    case 'consent':
      return f.required ? z.literal(true, { message: msg || 'Please confirm to continue' }) : z.boolean().optional();
    default: {
      let t = z.string().trim();
      if (f.validation?.max) t = t.max(f.validation.max, `Maximum ${f.validation.max} characters`);
      if (f.validation?.min) t = t.min(f.validation.min, `Minimum ${f.validation.min} characters`);
      if (f.validation?.pattern) t = t.regex(new RegExp(f.validation.pattern), msg || `${f.label} is not valid`);
      s = t;
    }
  }
  if (f.required) {
    // empty strings must fail with a friendly "required" message
    return z.string({ message: req }).trim().min(1, req).pipe(/** @type {any} */ (s));
  }
  return z.union([z.literal(''), s]).optional();
}

/**
 * Builds a Zod schema for a whole form (or a subset of steps).
 * Hidden conditional fields are ignored, so they never block submission.
 * @param {{steps: {title: string, fields: FormField[]}[]}} def
 * @param {{steps?: number[]}} [opts]
 */
export function buildFormSchema(def, opts = {}) {
  const steps = opts.steps ? def.steps.filter((_, i) => opts.steps?.includes(i)) : def.steps;
  const fields = steps.flatMap((s) => s.fields);
  // Validation runs per visible field in superRefine so conditional (hidden) fields never block submission.
  return z
    .object({})
    .passthrough()
    .superRefine((values, ctx) => {
      for (const f of fields) {
        if (!isFieldVisible(f, values)) continue;
        const r = fieldSchema(f).safeParse(values[f.name] ?? (f.type === 'checkbox' || f.type === 'consent' ? false : ''));
        if (!r.success) ctx.addIssue({ code: 'custom', path: [f.name], message: r.error.issues[0]?.message || 'Invalid value' });
      }
    });
}

/**
 * Strips unknown keys and hidden fields; used by the API before storing a submission.
 * @param {{steps: {fields: FormField[]}[]}} def @param {Record<string, unknown>} values
 */
export function pickFormValues(def, values) {
  const out = {};
  for (const f of def.steps.flatMap((s) => s.fields)) {
    if (f.type === 'hidden' || !isFieldVisible(f, values)) continue;
    if (values[f.name] !== undefined && values[f.name] !== '') out[f.name] = values[f.name];
  }
  return out;
}
