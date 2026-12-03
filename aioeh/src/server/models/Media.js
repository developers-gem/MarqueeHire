// @ts-check
import { Schema, model, clean, contentSchema } from './_base.js';

const mediaSchema = contentSchema('m', {
  kind: { type: String, enum: ['image', 'video', 'external-video', 'document'], default: 'image', index: true },
  provider: { type: String, enum: ['local', 'cloudinary', 'external'], default: 'local' },
  file: String, // local relative path
  publicId: String, // cloudinary
  url: String, // cloudinary secure_url or external video URL
  mime: String,
  format: String,
  width: { type: Number, min: 0 },
  height: { type: Number, min: 0 },
  bytes: { type: Number, min: 0 },
  duration: Number,
  originalName: { type: String, maxlength: 255 },
  alt: { type: String, default: '', maxlength: 300 },
  title: { type: String, default: '', maxlength: 200 },
  description: { type: String, default: '', maxlength: 2000 },
  folder: { type: String, default: 'uploads', index: true, maxlength: 80 },
  tags: { type: [String], default: [] },
  blurDataUrl: String,
  dominantColor: String,
  focal: { x: Number, y: Number },
  legacyUrl: { type: String, index: true },
  version: { type: Number, default: 1 },
});
mediaSchema.index({ title: 'text', alt: 'text', description: 'text', tags: 'text', originalName: 'text' });
mediaSchema.index({ createdAt: -1 });
export const Media = model('Media', mediaSchema);

/** Where each media item is used (page/section/collection item) — blocks deleting media that is in use. */
const usageSchema = clean(new Schema({ media: { type: String, ref: 'Media', index: true }, entityType: String, entityId: String, label: String, path: String }));
usageSchema.index({ entityType: 1, entityId: 1 });
export const MediaUsage = model('MediaUsage', usageSchema);
