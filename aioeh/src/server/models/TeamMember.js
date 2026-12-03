// @ts-check
import { model, contentSchema } from './_base.js';

export const TeamMember = model('TeamMember', contentSchema('team', {
  name: { type: String, required: true, maxlength: 100 },
  role: { type: String, maxlength: 100 },
  photo: { type: String, ref: 'Media' },
  bio: { type: String, maxlength: 600 },
  phone: { type: String, maxlength: 40 },
  email: { type: String, maxlength: 120 },
  order: { type: Number, default: 0 },
  active: { type: Boolean, default: true, index: true },
}));
