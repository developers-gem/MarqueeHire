'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { paymentsApi } from '@/web/lib/api/services.js';
import { toApiError } from '@/web/lib/api/client.js';
import { formatEUR } from '@/web/lib/format.js';
import { Spinner, Alert } from '@/web/components/ui/States.jsx';
import { ButtonLink } from '@/web/components/ui/Button.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';

export const headers = () => ({ 'Cache-Control': 'private, no-store' });


/** Shows status only — the provider webhook is the source of truth (polls until final). */
export default function PayConfirmationView({ data: loaderData }) {
  const sp = useSearchParams();
  const [state, setState] = useState({ p: null, error: null, tries: 0 });
  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    const poll = async () => {
      try {
        const p = await paymentsApi.status(sp.get('p'), sp.get('t'));
        if (cancelled) return;
        setState({ p, error: null, tries });
        if (['pending', 'created'].includes(p.status) && tries++ < 15) setTimeout(poll, 2000);
      } catch (e) {
        if (!cancelled) setState({ p: null, error: toApiError(e), tries });
      }
    };
    poll();
    return () => void (cancelled = true);
  }, [sp]);
  const p = state.p;
  const ok = p?.status === 'succeeded';
  return (
    <section className="section bg-ivory">
      <div className="container-narrow">
        {!p && !state.error && <Spinner label="Checking your payment…" />}
        {state.error && <Alert title="We couldn’t find that payment">{state.error.message}</Alert>}
        {p && (
          <div className="rounded-3xl bg-white p-8 text-center shadow-card sm:p-12" role="status">
            <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${ok ? 'bg-emerald-50 text-emerald-700' : p.status === 'pending' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>
              <Icon name={ok ? 'tick' : p.status === 'pending' ? 'clock' : 'alert'} size={32} />
            </span>
            <h1 className="text-h2 mt-6">{ok ? 'Payment received — thank you' : p.status === 'pending' ? 'Your payment is processing' : p.status === 'cancelled' ? 'Payment cancelled' : 'Your payment was not completed'}</h1>
            <p className="text-lead mx-auto mt-4 max-w-lg">
              {ok ? `We’ve received ${formatEUR(p.amountCents)} against reference ${p.reference}${p.card ? ` (${p.card})` : ''}. A receipt is on its way to your inbox.`
                : p.status === 'pending' ? 'This can take a few moments. You’ll receive an email as soon as it’s confirmed.'
                : `${p.failureReason && p.status === 'failed' ? `${p.failureReason}. ` : ''}No money has been taken. You can try again, or call us to pay by phone.`}
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              {!ok && p.status !== 'pending' && (p.order ? <ButtonLink href={p.order.href} variant="primary">Try again</ButtonLink>
                : p.purpose === 'payment_request' ? <p className="w-full text-sm text-muted">Use the payment link in your email to try again.</p>
                : <ButtonLink href="/pay-online/" variant="primary">Try again</ButtonLink>)}
              {ok && p.order && <ButtonLink href={p.order.href} variant="secondary">View order {p.order.number}</ButtonLink>}
              <ButtonLink href="/" variant={ok ? 'primary' : 'secondary'}>Back to home</ButtonLink>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
