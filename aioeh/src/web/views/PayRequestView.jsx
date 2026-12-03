'use client';
import { useRef, useState } from 'react';
import { paymentsApi } from '@/web/lib/api/services.js';
import { toApiError } from '@/web/lib/api/client.js';
import { formatEUR, formatYmd } from '@/web/lib/format.js';
import { useSite } from '@/web/hooks/site.js';
import { Alert } from '@/web/components/ui/States.jsx';
import { Button } from '@/web/components/ui/Button.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';

/** Staff-issued payment link: fixed amount + reference (the customer cannot change them). */

export const headers = () => ({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });


export default function PayRequestView({ data: loaderData }) {
  const { request: r, token, error } = loaderData;
  const site = useSite()?.site;
  const idem = useRef(null);
  const [state, setState] = useState({ busy: false, error: null });
  const pay = async () => {
    setState({ busy: true, error: null });
    idem.current = idem.current || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    try {
      const s = await paymentsApi.payRequest(token, idem.current);
      window.location.assign(s.redirectUrl);
    } catch (e) {
      setState({ busy: false, error: toApiError(e).message });
    }
  };
  return (
    <section className="section bg-ivory">
      <div className="container-narrow">
        <div className="rounded-3xl bg-white p-8 shadow-card sm:p-12">
          {!r ? (
            <Alert title="This payment link isn’t valid">{error === 'not_found' ? 'It may have been replaced by a newer link, or typed incorrectly.' : 'Please try again shortly.'} Call us on {site?.phone.display} if you need help.</Alert>
          ) : r.status === 'paid' ? (
            <div className="text-center"><span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Icon name="tick" size={32} /></span><h1 className="text-h2 mt-6">Already paid — thank you</h1><p className="text-lead mt-3">{formatEUR(r.amountCents)} against {r.reference} has been received.</p></div>
          ) : r.status !== 'open' ? (
            <Alert title={r.status === 'expired' ? 'This payment link has expired' : 'This payment link was cancelled'}>Please contact us on {site?.phone.display} and we’ll send you a new one.</Alert>
          ) : (
            <>
              <p className="eyebrow">Secure payment</p>
              <h1 className="text-h2 mt-3">{r.name ? `${r.name.split(' ')[0]}, ` : ''}pay {formatEUR(r.amountCents)}</h1>
              <dl className="mt-6 divide-y divide-line rounded-2xl border border-line">
                <div className="flex justify-between gap-4 px-5 py-3"><dt className="text-muted">Reference</dt><dd className="font-semibold">{r.reference}</dd></div>
                {r.description && <div className="flex justify-between gap-4 px-5 py-3"><dt className="text-muted">For</dt><dd className="text-right">{r.description}</dd></div>}
                <div className="flex justify-between gap-4 px-5 py-3 text-lg"><dt className="font-bold">Amount</dt><dd className="font-bold">{formatEUR(r.amountCents)}</dd></div>
                <div className="flex justify-between gap-4 px-5 py-3 text-sm"><dt className="text-muted">Link valid until</dt><dd>{formatYmd(String(r.expiresAt).slice(0, 10))}</dd></div>
              </dl>
              {state.error && <Alert className="mt-6">{state.error}</Alert>}
              <Button onClick={pay} loading={state.busy} className="mt-8 w-full"><Icon name="card" size={18} /> Pay {formatEUR(r.amountCents)} securely</Button>
              <p className="mt-4 text-center text-sm text-muted">You’ll pay on our payment provider’s secure page with 3-D Secure. We never see or store your card details.</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
