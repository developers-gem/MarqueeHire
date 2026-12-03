// @ts-check
import { Schema, model, clean } from './_base.js';

/** Permission catalogue: one document per `module.action` (e.g. "pages.publish"), seeded from @aioeh/shared/cms. */
const permissionSchema = clean(new Schema({
  _id: { type: String, match: /^[a-zA-Z]+\.(read|write|publish|delete)$/ },
  module: { type: String, required: true, index: true },
  action: { type: String, required: true, enum: ['read', 'write', 'publish', 'delete'] },
  label: String,
  description: String,
}, { timestamps: true }));
export const Permission = model('Permission', permissionSchema);
