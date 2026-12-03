'use client';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { basketApi } from '@/web/lib/api/services.js';
import { toApiError } from '@/web/lib/api/client.js';
import { formatEUR, formatYmd } from '@/web/lib/format.js';
import { Spinner, Alert } from '@/web/components/ui/States.jsx';
import { ButtonLink } from '@/web/components/ui/Button.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';
import { useSite } from '@/web/hooks/site.js';

export const headers = () => ({ 'Cache-Control': 'private, no-store' });


export default function OrderConfirmationView({ data: loaderData }) {
  const { number } = useParams();
  const sp = useSearchParams();
  const site = useSite()?.site;
  const [state, setState] = useState({ order: null, error: null });
  useEffect(() => {
    basketApi.order(number, sp.get('t')).then((order) => setState({ order, error: null })).catch((e) => setState({ order: null, error: toApiError(e) }));
  }, [number, sp]);
  const o = state.order;
  const [paying, setPaying] = useState(false);
  const pay = async () => {
    setPaying(true);
    try { const r = await basketApi.payOrder(number, sp.get('t')); window.location.assign(r.redirectUrl); } catch (e) { setPaying(false); setState((x) => ({ ...x, payError: toApiError(e).message })); }
  };
  const awaitingPayment = o?.status === 'pending_payment';
  const paidLabel = { paid: 'Paid in full', deposit_paid: 'Deposit paid', pending: 'Payment processing', failed: 'Payment not completed' }[o?.paymentStatus];
  return (
    <section className="section bg-ivory">
      <div className="container-narrow">
        {!o && !state.error && <Spinner label="Loading your order…" />}
        {state.error && <Alert title="We couldn’t find that order">{state.error.message} If you placed an order, check your email or call us on {site?.phone.display}.</Alert>}
        {o && (
          <div className="rounded-3xl bg-white p-8 text-center shadow-card sm:p-12">
            <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${awaitingPayment ? 'bg-gold-100 text-gold-700' : 'bg-emerald-50 text-emerald-700'}`}><Icon name={awaitingPayment ? 'card' : 'tick'} size={32} /></span>
            <p className="eyebrow mt-6">Order {o.number}{paidLabel ? ` · ${paidLabel}` : ''}</p>
            {awaitingPayment ? (
              <>
                <h1 className="text-h2 mt-3">Your order is waiting for payment</h1>
                <p className="text-lead mx-auto mt-4 max-w-xl">The payment wasn’t completed{o.paymentStatus === 'failed' ? ' — your card was not charged' : ''}. You can try again now; nothing is booked until payment is received and the office confirms availability.</p>
                {state.payError && <Alert className="mt-4 text-left">{state.payError}</Alert>}
                <button type="button" onClick={pay} disabled={paying} className="btn btn-primary mt-6">{paying ? <Icon name="spinner" size={18} className="animate-spin" /> : <Icon name="card" size={18} />} Complete payment of {formatEUR(o.paymentPlan.amountCents)}</button>
              </>
            ) : (
              <>
                <h1 className="text-h2 mt-3">Thank you, {o.customer.firstName} — we’ve received your order</h1>
                <p className="text-lead mx-auto mt-4 max-w-xl">We’ll check availability for <strong>{formatYmd(o.hireStart)}{o.hireEnd ? ` – ${formatYmd(o.hireEnd)}` : ''}</strong> and contact you to confirm{o.paymentStatus === 'paid' || o.paymentStatus === 'deposit_paid' ? '' : ' and send a secure payment link'}. A copy has been sent to {o.customer.email}.</p>
              </>
            )}
            <ul className="mx-auto mt-8 max-w-md divide-y divide-line rounded-2xl border border-line text-left">
              {o.items.map((l) => <li key={l.id} className="flex justify-between gap-4 px-5 py-3"><span>{l.qty} × {l.name}</span><span className="font-semibold">{formatEUR(l.lineTotalExVatCents)}</span></li>)}
              {o.quoteItems.map((l) => <li key={l.id} className="flex justify-between gap-4 px-5 py-3"><span>{l.qty} × {l.name}</span><span className="text-sm text-muted">price to be confirmed</span></li>)}
              {o.charges?.delivery?.status === 'tbc' && <li className="flex justify-between px-5 py-3"><span>Delivery &amp; collection</span><span className="text-sm text-muted">to be confirmed</span></li>}
              {o.charges?.delivery?.status === 'priced' && <li className="flex justify-between px-5 py-3"><span>{o.charges.delivery.label}</span><span className="font-semibold">{formatEUR(o.charges.delivery.feeExVatCents)}</span></li>}
              <li className="flex justify-between px-5 py-3"><span>VAT</span><span className="font-semibold">{formatEUR(o.charges?.vatCents ?? o.totals.vat)}</span></li>
              <li className="flex justify-between px-5 py-3 text-lg font-bold"><span>{o.priceToBeConfirmed ? 'Total so far' : 'Total'}</span><span>{formatEUR(o.charges?.totalCents ?? o.totals.total)}</span></li>
              {o.amountPaidCents > 0 && <li className="flex justify-between px-5 py-3 text-emerald-700"><span>Paid</span><span className="font-semibold">{formatEUR(o.amountPaidCents)}</span></li>}
            </ul>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/" variant="primary">Back to home</ButtonLink>
              <ButtonLink href="/product-hire/" variant="secondary">Continue browsing</ButtonLink>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
