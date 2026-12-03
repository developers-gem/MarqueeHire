'use client';
import { formatEUR } from '../../lib/format.js';

/**
 * Charges breakdown from the server (`charges` = calculateCharges() output). Anything the office still has to price
 * (quote-only items, delivery) is shown as "to be confirmed" — never as €0.
 */
export function BasketSummary({ charges, totals, quoteCount = 0, children, title = 'Order summary' }) {
  const c = charges || { itemsExVatCents: totals.subtotalExVat, subtotalExVatCents: totals.subtotalExVat, vatRate: totals.vatRate, vatCents: totals.vat, totalCents: totals.total, delivery: { status: 'none' }, damageWaiverExVatCents: 0 };
  const Row = ({ label, value, strong }) => <div className="flex justify-between gap-4"><dt className={strong ? 'font-bold text-ink' : undefined}>{label}</dt><dd className={strong ? 'font-bold text-ink' : 'font-semibold text-ink'}>{value}</dd></div>;
  return (
    <div className="rounded-3xl bg-white p-7 shadow-card">
      <h2 className="text-xl font-bold">{title}</h2>
      <dl className="mt-5 space-y-3 text-[0.95rem]">
        {c.hireStart && <Row label="Hire" value={`${c.hireStart.split('-').reverse().join('/')}${c.hireEnd ? ` – ${c.hireEnd.split('-').reverse().join('/')}` : ''} · ${c.hireDays} day${c.hireDays === 1 ? '' : 's'}`} />}
        <Row label="Items (ex VAT)" value={formatEUR(c.itemsExVatCents)} />
        {c.delivery?.status === 'priced' && <Row label={c.delivery.label} value={formatEUR(c.delivery.feeExVatCents)} />}
        {c.delivery?.status === 'tbc' && <Row label="Delivery & collection" value="To be confirmed" />}
        {c.damageWaiverExVatCents > 0 && <Row label="Damage waiver" value={formatEUR(c.damageWaiverExVatCents)} />}
        {(c.adjustments || []).map((a) => <Row key={a.label} label={a.label} value={formatEUR(a.amountExVatCents)} />)}
        <Row label={`VAT @ ${c.vatRate}%`} value={formatEUR(c.vatCents)} />
        <div className="border-t border-line pt-3 text-lg"><Row label={c.priceToBeConfirmed ? 'Total so far' : 'Total'} value={formatEUR(c.totalCents)} strong /></div>
        {quoteCount > 0 && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-900">+ {quoteCount} item{quoteCount > 1 ? 's' : ''} on your quote request — priced by our office when we confirm your booking.</p>}
        {c.payment?.mode !== 'request' && c.payment?.amountCents > 0 && <Row label={c.payment.mode === 'deposit' ? 'Deposit due now' : 'Due now'} value={formatEUR(c.payment.amountCents)} strong />}
      </dl>
      {children}
    </div>
  );
}
