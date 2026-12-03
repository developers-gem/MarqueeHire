// @ts-check
import { Schema, Mixed, model, clean } from './_base.js';

/** Navigation menus keyed by location: header (incl. mega menu), footer (columns), legal. */
const menuSchema = clean(new Schema({ _id: { type: String, enum: ['header', 'footer', 'legal'] }, items: { type: [Mixed], default: [] }, updatedBy: String }, { timestamps: true, minimize: false }));
export const Menu = model('Menu', menuSchema);
