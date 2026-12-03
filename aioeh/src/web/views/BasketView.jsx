'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IRISH_COUNTIES } from '#shared/money';
import { validateHireDates, addDays } from '#shared/hire';
import { useBasket } from '@/web/hooks/basket.jsx';
import { useSite } from '@/web/hooks/site.js';
import { formatEUR, cn } from '@/web/lib/format.js';
import { Img } from '@/web/components/ui/Img.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';
import { Alert, Spinner, EmptyState } from '@/web/components/ui/States.jsx';
import { Button } from '@/web/components/ui/Button.jsx';
import { QuantityStepper } from '@/web/components/catalogue/Cards.jsx';
import { BasketSummary } from '@/web/components/catalogue/BasketSummary.jsx';

export const headers = () => ({ 'Cache-Control': 'private, no-store' });


const fmtDate = (d) => d.split('-').reverse().join('/');

export default function BasketView({ data: loaderData }) {
  const b = useBasket();
  const commerce = useSite()?.commerce;
  const router = useRouter();
  const navigate = (to, o) => (o?.replace ? router.replace(to) : router.push(to));
  const [hire, setHire] = useState({ hireStart: '', hireEnd: '', fulfilment: 'collection', county: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [lineErr, setLineErr] = useState(null);

  useEffect(() => {
    if (b?.basket) setHire((h) => ({ ...h, hireStart: b.basket.hireStart || '', hireEnd: b.basket.hireStart && b.basket.hireEnd !== addDays(b.basket.hireStart, Math.round((commerce?.rentalPeriodHours || 72) / 24)) ? b.basket.hireEnd || '' : '', fulfilment: b.basket.fulfilment || 'collection', county: b.basket.deliveryCounty || '' }));
  }, [b?.basket?.hireStart, b?.basket?.hireEnd, b?.basket?.fulfilment, b?.basket?.deliveryCounty]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!b || b.status === 'idle' || (b.status === 'loading' && !b.basket)) return <Page><Spinner label="Loading your basket…" /></Page>;
  if (b.status === 'error' && !b.basket) return <Page><Alert title="We couldn’t load your basket">Please refresh the page or try again shortly.</Alert></Page>;
  const basket = b.basket;
  if (!basket?.items?.length) return <Page>{basket?.notices?.map((n) => <Alert key={n} className="mb-4">{n}</Alert>)}<EmptyState title="Your basket is empty" text="Browse our party packages and product hire range to start an order or a quote request." cta={{ label: 'Browse product hire', href: '/product-hire/' }} /></Page>;

  const standardDays = Math.round((commerce.rentalPeriodHours || 72) / 24);
  const t = new Date(Date.now() + commerce.leadTimeHours * 3600_000);
  if (t.getUTCHours() + t.getUTCMinutes() > 0) t.setUTCDate(t.getUTCDate() + 1);
  const min = t.toISOString().slice(0, 10);
  const set = (patch) => { setHire({ ...hire, ...patch }); setErrors({}); };

  const proceed = async (e) => {
    e.preventDefault();
    const v = validateHireDates({ hireStart: hire.hireStart, hireEnd: hire.hireEnd || undefined }, commerce);
    if (hire.fulfilment === 'delivery' && !hire.county) v.county = 'Choose the county for delivery';
    if (Object.keys(v).length) return setErrors(v);
    setBusy(true);
    const r = await b.setHire({ hireStart: hire.hireStart, hireEnd: hire.hireEnd || undefined, fulfilment: hire.fulfilment, county: hire.fulfilment === 'delivery' ? hire.county : undefined });
    setBusy(false);
    if (!r.ok) return setErrors({ hireStart: r.error.fieldErrors.hireStart || r.error.fieldErrors.hireDate, hireEnd: r.error.fieldErrors.hireEnd, county: r.error.fieldErrors.fulfilment, form: Object.keys(r.error.fieldErrors).length ? undefined : r.error.message });
    if (r.basket.items.some((l) => l.problem)) return setLineErr('Please fix the quantities highlighted below.');
    navigate('/checkout/');
  };
  const change = async (fn) => {
    setLineErr(null);
    const r = await fn();
    if (!r.ok) setLineErr(r.error.message);
  };
  const Line = ({ l }) => (
    <li className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
      <Link href={l.href} className="w-24 shrink-0 overflow-hidden rounded-xl bg-ivory"><Img media={l.image} sizes="96px" className="aspect-square" contain={l.kind !== 'package'} /></Link>
      <div className="min-w-0 flex-1">
        <Link href={l.href} className="font-bold text-ink hover:text-brand-700">{l.name}</Link>
        <p className="text-sm text-muted">{l.mode === 'order' ? `${formatEUR(l.unitPriceExVatCents)} ex VAT ${l.pricingUnitLabel}` : 'Price on request — confirmed by our office'}</p>
        {l.availability === 'limited' && <p className="text-xs font-semibold text-gold-700">Limited stock — availability confirmed by our office</p>}
        {l.problem && <p className="field-error" role="alert">{l.problem}</p>}
      </div>
      <div className="flex items-center gap-4">
        <QuantityStepper id={`q-${l.id}`} label={`Quantity of ${l.name}`} value={l.qty} min={l.minQty || 1} max={l.maxQty || 9999} onChange={(q) => change(() => b.update(l.id, q))} />
        <p className="w-24 text-right font-bold text-ink">{l.mode === 'order' ? formatEUR(l.lineTotalExVatCents) : 'TBC'}</p>
        <button type="button" onClick={() => change(() => b.remove(l.id))} className="grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-red-50 hover:text-red-700" aria-label={`Remove ${l.name}`}><Icon name="trash" size={18} /></button>
      </div>
    </li>
  );
  const payNote = basket.charges.payment.mode === 'request' ? basket.charges.payment.reason : basket.charges.payment.mode === 'deposit' ? `You’ll pay a ${commerce.depositPct}% deposit securely at checkout; the office then confirms availability.` : 'You’ll pay securely at checkout; the office then confirms availability.';

  return (
    <Page>
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          {basket.notices?.map((n) => <Alert key={n}>{n}</Alert>)}
          {lineErr && <Alert>{lineErr}</Alert>}
          {basket.orderItems.length > 0 && (
            <section aria-labelledby="order-items"><h2 id="order-items" className="mb-3 text-lg font-bold text-ink">Items to order</h2>
              <ul className="divide-y divide-line rounded-3xl bg-white shadow-card">{basket.orderItems.map((l) => <Line key={l.id} l={l} />)}</ul></section>
          )}
          {basket.quoteItems.length > 0 && (
            <section aria-labelledby="quote-items"><h2 id="quote-items" className="mb-1 text-lg font-bold text-ink">Quote request</h2>
              <p className="mb-3 text-sm text-muted">These items are priced individually. We’ll include them in your booking confirmation with a price.</p>
              <ul className="divide-y divide-line rounded-3xl bg-white shadow-card">{basket.quoteItems.map((l) => <Line key={l.id} l={l} />)}</ul></section>
          )}
          <Link href="/product-hire/" className="link-arrow"><Icon name="chevron-left" size={16} /> Continue browsing</Link>
        </div>
        <form onSubmit={proceed} className="space-y-6 lg:col-span-4" noValidate>
          <fieldset className="rounded-3xl bg-white p-7 shadow-card">
            <legend className="float-left mb-5 w-full text-xl font-bold text-ink">Hire dates</legend>
            <div className="clear-both grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div>
                <label htmlFor="hire-start" className="field-label">Start (collection/delivery) <span className="text-red-700" aria-hidden="true">*</span></label>
                <input id="hire-start" type="date" min={min} value={hire.hireStart} onChange={(e) => set({ hireStart: e.target.value })} required aria-invalid={errors.hireStart ? 'true' : 'false'} aria-describedby="hire-help hire-start-err" className="field-input" />
                {errors.hireStart && <p id="hire-start-err" role="alert" className="field-error">{errors.hireStart}</p>}
              </div>
              <div>
                <label htmlFor="hire-end" className="field-label">Return date</label>
                <input id="hire-end" type="date" min={hire.hireStart || min} value={hire.hireEnd} onChange={(e) => set({ hireEnd: e.target.value })} aria-invalid={errors.hireEnd ? 'true' : 'false'} aria-describedby="hire-end-help hire-end-err" className="field-input" />
                <p id="hire-end-help" className="field-help">{hire.hireStart && !hire.hireEnd ? `Standard hire: return by ${fmtDate(addDays(hire.hireStart, standardDays))}` : `Leave blank for the standard ${standardDays}-day hire`}</p>
                {errors.hireEnd && <p id="hire-end-err" role="alert" className="field-error">{errors.hireEnd}</p>}
              </div>
            </div>
            <p id="hire-help" className="field-help">Earliest start: {fmtDate(min)} ({commerce.leadTimeHours} hours’ notice).</p>
            <div className="mt-6 space-y-3" role="radiogroup" aria-label="Collection or delivery">
              {[['collection', 'Collect from our Wexford yard', commerce.collectionAddress], ...(commerce.deliveryEnabled ? [['delivery', 'Delivery & collection', commerce.deliveryNote]] : [])].map(([v, l, d]) => (
                <label key={v} className={cn('flex cursor-pointer gap-3 rounded-xl border p-4 transition', hire.fulfilment === v ? 'border-brand-600 bg-brand-50' : 'border-line')}>
                  <input type="radio" name="fulfilment" value={v} checked={hire.fulfilment === v} onChange={() => set({ fulfilment: v })} className="mt-1 h-4 w-4 accent-brand-700" />
                  <span><span className="block font-semibold text-ink">{l}</span><span className="text-sm text-muted">{d}</span></span>
                </label>
              ))}
            </div>
            {hire.fulfilment === 'delivery' && (
              <div className="mt-4">
                <label htmlFor="del-county" className="field-label">Delivery county <span className="text-red-700" aria-hidden="true">*</span></label>
                <select id="del-county" value={hire.county} onChange={(e) => set({ county: e.target.value })} aria-invalid={errors.county ? 'true' : 'false'} className="field-input">
                  <option value="">Choose county</option>{IRISH_COUNTIES.map((c) => <option key={c}>{c}</option>)}
                </select>
                {errors.county && <p role="alert" className="field-error">{errors.county}</p>}
                <p className="field-help">You’ll enter the full delivery address at checkout.</p>
              </div>
            )}
            {errors.form && <p role="alert" className="field-error mt-3">{errors.form}</p>}
          </fieldset>
          <BasketSummary charges={basket.charges} quoteCount={basket.quoteItems.length}>
            {basket.charges.errors?.map((x) => <p key={x.message} role="alert" className="field-error mt-3">{x.message}</p>)}
            <Button type="submit" loading={busy} disabled={basket.charges.errors?.length > 0} className="mt-6 w-full">Continue to checkout <Icon name="arrow" size={18} /></Button>
            <p className="mt-4 text-center text-xs text-muted">{payNote}</p>
          </BasketSummary>
        </form>
      </div>
    </Page>
  );
}

function Page({ children }) {
  return (
    <>
      <header className="bg-ivory"><div className="container-x py-12 lg:py-16"><p className="eyebrow">Order online</p><h1 className="text-h1 mt-3">Your basket</h1></div></header>
      <section className="section-tight bg-stone/60"><div className="container-x">{children}</div></section>
    </>
  );
}
