// @ts-check
import { Schema, model, clean } from './_base.js';

/** Role = named set of Permission ids. System roles cannot be deleted; super_admin always holds every permission. */
const roleSchema = clean(new Schema({
  _id: { type: String, match: /^[a-z][a-z0-9_]{1,40}$/ },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, maxlength: 300 },
  permissions: { type: [{ type: String, ref: 'Permission' }], default: [] },
  system: { type: Boolean, default: false },
}, { timestamps: true }));
export const Role = model('Role', roleSchema);
