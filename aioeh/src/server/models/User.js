// @ts-check
import { Schema, ObjectId, model, clean, EMAIL_RE } from './_base.js';

/** Admin/staff account. Secrets (password hash, reset token hash) are never selected by default. */
const userSchema = clean(new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 200, match: EMAIL_RE },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, required: true, ref: 'Role', index: true },
  status: { type: String, enum: ['active', 'disabled'], default: 'active', index: true },
  failedLogins: { type: Number, default: 0 },
  lockedUntil: Date,
  lastLoginAt: Date,
  lastLoginIp: String,
  passwordChangedAt: Date,
  /** incremented to invalidate every access token immediately (role/password change, disable, "sign out everywhere") */
  tokenVersion: { type: Number, default: 0 },
  passwordReset: { type: new Schema({ tokenHash: String, expiresAt: Date, requestedAt: Date, requestIp: String }, { _id: false }), select: false },
  createdBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true }));
export const User = model('User', userSchema);
