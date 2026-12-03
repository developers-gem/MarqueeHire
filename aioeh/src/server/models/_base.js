// @ts-check
/** Shared Mongoose helpers. Content documents use readable string ids ("prd_1427", "m_ab12cd") so migrated
 *  references stay stable; operational records (users, enquiries, orders…) use ObjectIds. */
import mongoose from 'mongoose';
import { customAlphabet } from 'nanoid';

export const { Schema } = mongoose;
export const Mixed = Schema.Types.Mixed;
export const ObjectId = Schema.Types.ObjectId;
export const newId = (prefix) => `${prefix}_${customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)()}`;
export const model = (name, schema, collection) => mongoose.models[name] || mongoose.model(name, schema, collection);

/** toJSON: expose `id`, drop `_id`/`__v`. */
export function clean(schema) {
  schema.set('toJSON', { virtuals: false, versionKey: false, transform: (_d, r) => { r.id = r._id; delete r._id; return r; } });
  schema.set('toObject', { versionKey: false });
  return schema;
}

/** Content schema: string id with prefix, author stamps, timestamps. */
export function contentSchema(prefix, def, opts = {}) {
  return clean(new Schema({ _id: { type: String, default: () => newId(prefix) }, ...def, createdBy: String, updatedBy: String }, { timestamps: true, minimize: false, ...opts }));
}

export const seoField = { type: Mixed, default: {} };
export const statusField = (values = ['draft', 'published'], def = 'draft') => ({ type: String, enum: values, default: def, index: true });
export const slugField = { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ };
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const noteSchema = new Schema({ text: { type: String, maxlength: 4000 }, by: String, byName: String, at: { type: Date, default: Date.now } }, { _id: false });
