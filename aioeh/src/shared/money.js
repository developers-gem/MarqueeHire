// @ts-check
/** Pure money/date helpers — no Zod, safe to import in any client bundle. */
/** Money is always integer cents. VAT rate comes from CMS settings (default 23%). */

/** @param {number} cents @param {number} ratePct */
export const vatOf = (cents, ratePct) => Math.round((cents * ratePct) / 100);
/** @param {number} cents @param {number} ratePct */
export const incVat = (cents, ratePct) => cents + vatOf(cents, ratePct);

const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
/** @param {number} cents */
export const formatEUR = (cents) => eur.format((cents || 0) / 100);

/**
 * Totals are computed per line (unit inc-VAT is NOT rounded per unit) – matches the
 * current WooCommerce behaviour (subtotal ex VAT + VAT @ 23% = total).
 * @param {{unitPriceExVatCents: number, qty: number}[]} lines @param {number} ratePct
 */
export function basketTotals(lines, ratePct) {
  const subtotalExVat = lines.reduce((s, l) => s + l.unitPriceExVatCents * l.qty, 0);
  const vat = vatOf(subtotalExVat, ratePct);
  return { subtotalExVat, vat, total: subtotalExVat + vat, vatRate: ratePct, currency: 'EUR' };
}

/**
 * Earliest permitted hire start (lead-time rule, e.g. 48h notice), as YYYY-MM-DD (Europe/Dublin day).
 * @param {Date} now @param {number} leadHours
 */
export function earliestHireDate(now, leadHours) {
  const t = new Date(now.getTime() + leadHours * 3600_000);
  // round up to next whole day so "48h notice" is always satisfied
  if (t.getUTCHours() + t.getUTCMinutes() > 0) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

/**
 * @param {string} date YYYY-MM-DD
 * @param {{now?: Date, leadHours: number, blackoutDates?: string[]}} rules
 * @returns {string|null} error message or null if valid
 */
export function validateHireDate(date, rules) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 'Choose your hire date';
  const min = earliestHireDate(rules.now || new Date(), rules.leadHours);
  if (date < min) return `We need ${rules.leadHours} hours’ notice – the earliest available date is ${min.split('-').reverse().join('/')}`;
  if (rules.blackoutDates?.includes(date)) return 'Sorry, we are closed for orders on that date – please choose another';
  return null;
}

/** AIO payment reference, e.g. AIO12345 (format to be confirmed by client – see open question 7). */
export const AIO_REF_RE = /^AIO[-\s]?[A-Z0-9-]{2,20}$/i;

export const IRISH_COUNTIES = ['Carlow', 'Cavan', 'Clare', 'Cork', 'Donegal', 'Dublin', 'Galway', 'Kerry', 'Kildare', 'Kilkenny', 'Laois', 'Leitrim', 'Limerick', 'Longford', 'Louth', 'Mayo', 'Meath', 'Monaghan', 'Offaly', 'Roscommon', 'Sligo', 'Tipperary', 'Waterford', 'Westmeath', 'Wexford', 'Wicklow'];

