// @ts-check
import { model, contentSchema } from './_base.js';

const redirectSchema = contentSchema('rd', {
  from: { type: String, required: true, unique: true, match: /^\//, maxlength: 400 },
  to: { type: String, maxlength: 500 },
  code: { type: Number, enum: [301, 302, 410], default: 301 },
  match: { type: String, enum: ['exact', 'prefix'], default: 'exact' },
  note: String,
  source: { type: String, default: 'manual' },
  active: { type: Boolean, default: true, index: true },
  hits: { type: Number, default: 0 },
  lastHitAt: Date,
});
export const Redirect = model('Redirect', redirectSchema);
