// @ts-check
import { unprocessable, zodDetails } from '../lib/errors.js';

/**
 * Validate (and coerce/strip) request parts with Zod. Unknown body keys are stripped by z.object().
 * Parsed values: req.body (replaced), req.valid.query, req.valid.params.
 * @param {{ body?: import('zod').ZodType, query?: import('zod').ZodType, params?: import('zod').ZodType }} spec
 */
export const validate = (spec) => (req, res, next) => {
  req.valid = req.valid || {};
  for (const part of ['params', 'query', 'body']) {
    const schema = spec[part];
    if (!schema) continue;
    const r = schema.safeParse(req[part] ?? {});
    if (!r.success) return next(unprocessable(part === 'body' ? 'Please fix the highlighted fields' : `Invalid ${part}`, zodDetails(r.error)));
    if (part === 'body') req.body = r.data;
    else req.valid[part] = r.data;
  }
  next();
};
