// @ts-check
import mongoose from 'mongoose';

/** 404 monitor: URLs visitors (and crawlers) requested that matched no page or redirect. Reported in batches by the web server. */
const schema = new mongoose.Schema({
  path: { type: String, required: true, unique: true, maxlength: 500 },
  hits: { type: Number, default: 0 },
  firstSeenAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now },
  referrers: { type: [String], default: [] },
  bots: { type: Number, default: 0 },
  ignored: { type: Boolean, default: false, index: true },
}, { versionKey: false, collection: 'not_found_hits' });
// Self-cleaning: entries not seen for 180 days expire
schema.index({ lastSeenAt: 1 }, { expireAfterSeconds: 180 * 86400, name: 'ttl_lastSeen' });
export const NotFoundHit = mongoose.models.NotFoundHit || mongoose.model('NotFoundHit', schema);
