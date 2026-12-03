// @ts-check
export { formatEUR } from '#shared/money';
const df = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Dublin' });
/** @param {string} iso */
export const formatDate = (iso) => (iso ? df.format(new Date(iso)) : '');
/** @param {string} ymd YYYY-MM-DD */
export const formatYmd = (ymd) => (ymd ? df.format(new Date(`${ymd}T12:00:00Z`)) : '');
/** @param {...(string|false|null|undefined)} c */
export const cn = (...c) => c.filter(Boolean).join(' ');
