// @ts-check
/**
 * Product-hire rules shared by the API (authoritative), the website (display) and the CMS.
 * Pure functions, no dependencies — safe in any bundle.
 *
 * Nothing here assumes a product has a fixed price or is automatically bookable:
 *  - `orderMode: 'quote'` products (or any without a price) go on a quote request, never into a priced total;
 *  - availability "on_request"/"unavailable" blocks online ordering;
 *  - every online order is a request that the office confirms (unless the client enables pay-at-checkout,
 *    which is still refused while any part of the price is "to be confirmed").
 */
import { vatOf } from './money.js';

export const PRICING_UNITS = {
  item: { label: 'per item', perDay: false },
  set: { label: 'per set', perDay: false },
  pack: { label: 'per pack', perDay: false },
  hire: { label: 'per hire', perDay: false },
  day: { label: 'per item per day', perDay: true },
  metre: { label: 'per metre', perDay: false },
  sqm: { label: 'per m²', perDay: false },
};
export const AVAILABILITY = {
  available: { label: 'Available to order', orderable: true, tone: 'ok' },
  limited: { label: 'Limited stock — confirmed by our office', orderable: true, tone: 'warn' },
  on_request: { label: 'Available on request', orderable: false, tone: 'info' },
  unavailable: { label: 'Currently unavailable', orderable: false, tone: 'off' },
};
export const PAYMENT_MODES = {
  request: 'Request to book — no payment at checkout; the office confirms and sends a payment link',
  full: 'Pay the full amount at checkout',
  deposit: 'Pay a deposit at checkout',
};

/**
 * How a product can be obtained online.
 * @param {{orderMode?: string, priceExVatCents?: number, availability?: string, status?: string}} p
 * @returns {'order'|'quote'|'unavailable'}
 */
export function productMode(p) {
  if (p.availability === 'unavailable') return 'unavailable';
  if (p.orderMode === 'quote' || !(p.priceExVatCents > 0) || p.availability === 'on_request') return 'quote';
  return 'order';
}

const DAY = 86400_000;
const d = (s) => new Date(`${s}T12:00:00Z`);
/** Whole hire days between start (collection/delivery) and end (return); same day = 1. */
export const hireDays = (start, end) => (start && end ? Math.max(1, Math.round((+d(end) - +d(start)) / DAY)) : 1);
export const addDays = (s, n) => new Date(+d(s) + n * DAY).toISOString().slice(0, 10);

/**
 * Validate hire dates against commerce settings.
 * @returns {Record<string,string>} field → message (empty when valid)
 */
export function validateHireDates({ hireStart, hireEnd }, c, now = new Date()) {
  const errors = {};
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(hireStart || '')) { errors.hireStart = 'Choose your hire start date'; return errors; }
  const lead = c.leadTimeHours ?? 48;
  const t = new Date(now.getTime() + lead * 3600_000);
  if (t.getUTCHours() + t.getUTCMinutes() > 0) t.setUTCDate(t.getUTCDate() + 1);
  const earliest = t.toISOString().slice(0, 10);
  if (hireStart < earliest) errors.hireStart = `We need ${lead} hours’ notice — the earliest start date is ${earliest.split('-').reverse().join('/')}`;
  else if ((c.blackoutDates || []).includes(hireStart)) errors.hireStart = 'Sorry, we’re closed on that date — please choose another';
  if (hireEnd) {
    if (!re.test(hireEnd)) errors.hireEnd = 'Choose your return date';
    else if (hireEnd < hireStart) errors.hireEnd = 'The return date must be on or after the start date';
    else if ((c.blackoutDates || []).includes(hireEnd)) errors.hireEnd = 'Sorry, we’re closed on that date — please choose another return date';
    else if (c.maxOnlineHireDays && hireDays(hireStart, hireEnd) > c.maxOnlineHireDays) errors.hireEnd = `For hires longer than ${c.maxOnlineHireDays} days please contact us for a quote`;
  }
  return errors;
}

/**
 * Server-authoritative charges for a basket/order. All money in integer cents, ex VAT unless stated.
 *
 * @param {{
 *   lines: {qty: number, unitPriceExVatCents: number, pricingUnit?: string, mode: 'order'|'quote'}[],
 *   hireStart?: string|null, hireEnd?: string|null,
 *   fulfilment?: 'collection'|'delivery', county?: string|null,
 *   commerce: any
 * }} o
 */
export function calculateCharges({ lines, hireStart, hireEnd, fulfilment = 'collection', county, commerce: c }) {
  const rate = c.vatRate ?? 23;
  const end = hireEnd || (hireStart ? addDays(hireStart, Math.max(1, Math.round((c.rentalPeriodHours || 72) / 24))) : null);
  const days = hireDays(hireStart, end);
  const priced = lines.filter((l) => l.mode === 'order');
  const quoteLines = lines.length - priced.length;
  const lineTotals = priced.map((l) => Math.round(l.qty * l.unitPriceExVatCents * (PRICING_UNITS[l.pricingUnit || 'item']?.perDay ? days : 1)));
  const items = lineTotals.reduce((s, x) => s + x, 0);

  // delivery: "quote" (office prices it) unless the client configures county zones
  let delivery = { status: 'none', feeExVatCents: 0, label: 'Collection from our Wexford yard' };
  if (fulfilment === 'delivery') {
    const zone = c.deliveryPricing === 'zones' && county ? (c.deliveryZones || []).find((z) => (z.counties || []).includes(county)) : null;
    if (zone) {
      const free = c.freeDeliveryOverCents > 0 && items >= c.freeDeliveryOverCents;
      delivery = { status: 'priced', feeExVatCents: free ? 0 : zone.feeExVatCents, label: free ? `Delivery to Co. ${county} (free over threshold)` : `Delivery & collection — ${zone.name}` };
    } else delivery = { status: 'tbc', feeExVatCents: 0, label: 'Delivery price confirmed by our office' };
  }
  const waiver = c.damageWaiverPct > 0 ? Math.round((items * c.damageWaiverPct) / 100) : 0;
  const subtotal = items + delivery.feeExVatCents + waiver;
  const vat = vatOf(subtotal, rate);
  const total = subtotal + vat;
  const tbc = delivery.status === 'tbc' || quoteLines > 0;

  const errors = [];
  if (priced.length && c.minOrderExVatCents > 0 && items < c.minOrderExVatCents) errors.push({ path: 'items', message: `The minimum online order is €${(c.minOrderExVatCents / 100).toFixed(2)} ex VAT` });

  // what (if anything) is charged at checkout
  let mode = c.onlinePaymentMode === 'full' || c.onlinePaymentMode === 'deposit' ? c.onlinePaymentMode : 'request';
  let reason = mode === 'request' ? 'The office confirms availability first, then sends you a secure payment link.' : null;
  if (mode !== 'request' && (tbc || !priced.length)) { mode = 'request'; reason = 'Part of this order is priced by our office, so nothing is charged now — we’ll send a payment link with the confirmed total.'; }
  const payNow = mode === 'full' ? total : mode === 'deposit' ? Math.min(total, Math.max(c.depositMinCents || 0, Math.round((total * (c.depositPct || 0)) / 100))) : 0;

  return {
    hireStart: hireStart || null, hireEnd: end, hireDays: days,
    lineTotalsExVatCents: lineTotals, itemsExVatCents: items, delivery, damageWaiverExVatCents: waiver,
    subtotalExVatCents: subtotal, vatRate: rate, vatCents: vat, totalCents: total, currency: 'EUR',
    quoteLineCount: quoteLines, priceToBeConfirmed: tbc,
    payment: { mode, amountCents: payNow, reason },
    errors,
  };
}
