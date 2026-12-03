// @ts-check
import { Mixed, model, contentSchema } from './_base.js';

/** CMS-defined website forms (estimate, contact, careers): fields, recipients and copy. */
export const Form = model('Form', contentSchema('form', {
  key: { type: String, unique: true, required: true }, name: String, submitLabel: String, successTitle: String, successMessage: String,
  notifyEmails: [String], autoresponder: String, retentionDays: { type: Number, default: 730 }, steps: [Mixed],
}));
