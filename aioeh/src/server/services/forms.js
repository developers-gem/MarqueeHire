// @ts-check
/** Website form submissions (CMS-defined estimate/contact/careers forms) → structured Enquiry records. */
import { buildFormSchema, pickFormValues } from '#shared/forms';
import { Form } from '../models/index.js';
import { notFound, unprocessable, zodDetails, AppError } from '../lib/errors.js';
import { verifyTurnstile } from './captcha.js';
import { createFromWebsite, mapFormValues } from './enquiries.js';

const SOURCE = { estimate: 'estimate', contact: 'contact', careers: 'careers' };

export async function submitForm(key, body, meta = {}) {
  const form = await Form.findOne({ key: String(key) }).lean();
  if (!form) throw notFound('Form');
  if (body?.company_website) return { ok: true, id: null, successTitle: form.successTitle, successMessage: form.successMessage };
  if (!(await verifyTurnstile(body?.turnstileToken, meta.ip))) throw new AppError(400, 'captcha_failed', 'Please complete the spam check and try again');
  const parsed = buildFormSchema(form).safeParse(body || {});
  if (!parsed.success) throw unprocessable('Please check the highlighted fields', zodDetails(parsed.error));
  const values = pickFormValues(form, parsed.data);
  const utm = Object.fromEntries(Object.entries(body?.utm || {}).filter(([k]) => /^utm_[a-z]+$/.test(k)).map(([k, v]) => [k, String(v).slice(0, 120)]));
  const e = await createFromWebsite(mapFormValues(form.key, values), {
    source: SOURCE[form.key] || 'api', formKey: form.key, data: values, consent: Boolean(values.consent), retentionDays: form.retentionDays,
    meta: { ...meta, utm, page: String(body?.page || '') },
  });
  return { ok: true, id: String(e._id), reference: e.number, successTitle: form.successTitle, successMessage: form.successMessage };
}
