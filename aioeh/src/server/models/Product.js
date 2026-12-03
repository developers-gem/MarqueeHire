// @ts-check
import { Schema, Mixed, model, contentSchema, seoField, statusField, slugField } from './_base.js';
import { PRICING_UNITS, AVAILABILITY } from '#shared/hire';

const productSchema = contentSchema('prd', {
  name: { type: String, required: true, trim: true, maxlength: 140 },
  slug: slugField,
  legacySlug: String,
  legacyId: Number,
  kind: { type: String, enum: ['item', 'package'], default: 'item' },
  categories: { type: [{ type: String, ref: 'ProductCategory' }], index: true },
  sku: { type: String, maxlength: 40, index: true },
  /** online = priced, can be ordered; quote = added to a quote request (price confirmed by the office) */
  orderMode: { type: String, enum: ['online', 'quote'], default: 'online', index: true },
  priceExVatCents: { type: Number, default: 0, min: 0 },
  pricingUnit: { type: String, enum: Object.keys(PRICING_UNITS), default: 'item' },
  availability: { type: String, enum: Object.keys(AVAILABILITY), default: 'available', index: true },
  availabilityNote: { type: String, maxlength: 160 },
  caseSize: Number,
  minQty: { type: Number, default: 1, min: 1 },
  maxQty: { type: Number, min: 1 },
  highlights: [String],
  specifications: { type: [new Schema({ label: { type: String, maxlength: 60 }, value: { type: String, maxlength: 160 } }, { _id: false })], default: [] },
  components: [String],
  description: String,
  variants: { type: [Mixed], default: [] },
  image: { type: String, ref: 'Media' },
  gallery: { type: [{ type: String, ref: 'Media' }], default: [] },
  order: { type: Number, default: 0 },
  status: statusField(['draft', 'published'], 'published'),
  seo: seoField,
});
productSchema.index({ name: 'text', sku: 'text', highlights: 'text' });
productSchema.index({ status: 1, categories: 1, order: 1 });
productSchema.index({ status: 1, priceExVatCents: 1 });
export const Product = model('Product', productSchema);
