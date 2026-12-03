// @ts-check
import { Schema, ObjectId, model, clean } from './_base.js';

/** Opaque refresh tokens — only the SHA-256 hash is stored. `family` groups rotations of one sign-in (session). */
const refreshTokenSchema = clean(new Schema({
  user: { type: ObjectId, ref: 'User', index: true, required: true },
  tokenHash: { type: String, unique: true, required: true },
  family: { type: String, index: true, required: true },
  expiresAt: { type: Date, index: { expires: 0 } },
  revokedAt: Date,
  revokedReason: String,
  replacedBy: String,
  ip: String,
  userAgent: String,
}, { timestamps: true }));
export const RefreshToken = model('RefreshToken', refreshTokenSchema);
