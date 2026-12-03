'use client';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { checkoutSchema, IRISH_COUNTIES } from '#shared/commerce';
import { useBasket } from '@/web/hooks/basket.jsx';
import { useSite } from '@/web/hooks/site.js';
import { basketApi } from '@/web/lib/api/services.js';
import { toApiError } from '@/web/lib/api/client.js';
import { formatYmd, formatEUR } from '@/web/lib/format.js';
import { Field } from '@/web/components/forms/DynamicForm.jsx';
import { Alert, Spinner, EmptyState } from '@/web/components/ui/States.jsx';
import { Button } from '@/web/components/ui/Button.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';
import { BasketSummary } from '@/web/components/catalogue/BasketSummary.jsx';

export const headers = () => ({ 'Cache-Control': 'private, no-store' });


const FIELDS = [
  { name: 'firstName', type: 'text', label: 'First name', required: true, width: 'half', autocomplete: 'given-name' },
  { name: 'lastName', type: 'text', label: 'Last name', required: true, width: 'half', autocomplete: 'family-name' },
  { name: 'email', type: 'email', label: 'Email address', required: true, width: 'half', autocomplete: 'email' },
  { name: 'phone', type: 'tel', label: 'Phone', required: true, width: 'half', autocomplete: 'tel' },
  { name: 'company', type: 'text', label: 'Company name', width: 'full', autocomplete: 'organization' },
  { name: 'address1', type: 'text', label: 'Street address', required: true, width: 'full', autocomplete: 'address-line1' },
  { name: 'address2', type: 'text', label: 'Apartment, unit, etc.', width: 'full', autocomplete: 'address-line2' },
  { name: 'town', type: 'text', label: 'Town / city', required: true, width: 'half', autocomplete: 'address-level2' },
  { name: 'county', type: 'select', label: 'County', required: true, width: 'half', options: IRISH_COUNTIES, autocomplete: 'address-level1' },
  { name: 'eircode', type: 'eircode', label: 'Eircode', required: true, width: 'half', autocomplete: 'postal-code' },
  { name: 'notes', type: 'textarea', label: 'Order notes', width: 'full', placeholder: 'Anything we should know — e.g. preferred collection time' },
];
const DELIVERY_FIELDS = [
  { name: 'deliveryAddress1', type: 'text', label: 'Delivery / event address', required: true, width: 'full' },
  { name: 'deliveryAddress2', type: 'text', label: 'Address line 2', width: 'full' },
  { name: 'deliveryTown', type: 'text', label: 'Town', required: true, width: 'half' },
  { name: 'deliveryCounty', type: 'select', label: 'County', required: true, width: 'half', options: IRISH_COUNTIES },
  { name: 'deliveryEircode', type: 'eircode', label: 'Eircode (if known)', width: 'half' },
];
const SITE_FIELDS = [
  { name: 'contactOnDay', type: 'text', label: 'Contact on the day (name & phone)', width: 'full' },
  { name: 'siteNotes', type: 'textarea', label: 'Site & access notes', width: 'full', placeholder: 'Ground type, access width, parking, steps, preferred delivery time…' },
];

export default function CheckoutView({ data: loaderData }) {
  const b = useBasket();
  const commerce = useSite()?.commerce;
  const router = useRouter();
  const navigate = (to, o) => (o?.replace ? router.replace(to) : router.push(to));
  const [serverError, setServerError] = useState(null);
  const [redirecting, setRedirecting] = useState(false);
  // one key per checkout attempt: a double click or a retried request can never create two orders
  const [idempotencyKey] = useState(() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`));
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { firstName: '', lastName: '', email: '', phone: '', company: '', address1: '', address2: '', town: '', county: 'Wexford', eircode: '', notes: '', deliverySameAsBilling: true, deliveryAddress1: '', deliveryAddress2: '', deliveryTown: '', deliveryCounty: '', deliveryEircode: '', siteNotes: '', contactOnDay: '', terms: false, marketing: false },
    mode: 'onTouched',
  });
  const sameAddress = watch('deliverySameAsBilling');
  const basket = b?.basket;
  useEffect(() => {
    if (basket && basket.items.length && (!basket.hireStart || basket.items.some((l) => l.problem))) navigate('/basket/', { replace: true });
  }, [basket, navigate]);

  if (!basket) return <Shell><Spinner label="Loading checkout…" /></Shell>;
  if (!basket.items.length) return <Shell><EmptyState title="Your basket is empty" cta={{ label: 'Browse product hire', href: '/product-hire/' }} /></Shell>;

  const onSubmit = async (values) => {
    setServerError(null);
    try {
      const r = await basketApi.checkout(values, idempotencyKey);
      b.clear();
      if (r.next === 'payment' && r.redirectUrl) {
        setRedirecting(true);
        window.location.assign(r.redirectUrl); // provider's secure hosted payment page
        return;
      }
      navigate(`/order/${encodeURIComponent(r.orderNumber)}/confirmation/?t=${encodeURIComponent(r.viewToken)}`, { replace: true });
    } catch (e) {
      const err = toApiError(e);
      Object.entries(err.fieldErrors).forEach(([k, m]) => setError(k, { message: m }));
      if (err.fieldErrors.hireDate || err.fieldErrors.hireEnd || err.fieldErrors.items || Object.keys(err.fieldErrors).some((k) => k.startsWith('items.'))) return navigate('/basket/');
      setServerError(err.message);
    }
  };

  return (
    <Shell>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-10 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          {serverError && <Alert title="We couldn’t place your order">{serverError}</Alert>}
          <fieldset className="rounded-3xl bg-white p-7 shadow-card sm:p-8">
            <legend className="float-left mb-6 w-full text-xl font-bold text-ink">Your details</legend>
            <div className="clear-both grid gap-5 sm:grid-cols-2">
              {FIELDS.map((f) => <Field key={f.name} f={f} register={register} error={errors[f.name]?.message} idPrefix="checkout" />)}
            </div>
          </fieldset>
          {basket.fulfilment === 'delivery' && (
            <fieldset className="rounded-3xl bg-white p-7 shadow-card sm:p-8">
              <legend className="float-left mb-6 w-full text-xl font-bold text-ink">Delivery &amp; event location</legend>
              <div className="clear-both grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2"><Field f={{ name: 'deliverySameAsBilling', type: 'checkbox', label: 'Deliver to the address above' }} register={register} idPrefix="checkout" /></div>
                {!sameAddress && DELIVERY_FIELDS.map((f) => <Field key={f.name} f={f} register={register} error={errors[f.name]?.message} idPrefix="checkout" />)}
                {SITE_FIELDS.map((f) => <Field key={f.name} f={f} register={register} error={errors[f.name]?.message} idPrefix="checkout" />)}
              </div>
              <p className="mt-4 text-sm text-muted">{basket.charges.delivery.status === 'tbc' ? 'Our office will confirm the delivery & collection price with your booking.' : `Delivery to Co. ${basket.deliveryCounty}: ${basket.charges.delivery.label}.`}</p>
            </fieldset>
          )}
          <div className="rounded-3xl bg-white p-7 shadow-card sm:p-8">
            <h2 className="text-xl font-bold">Hire terms</h2>
            <ul className="mt-4 space-y-2 text-[0.95rem]">{commerce.orderTerms.map((t) => <li key={t} className="flex gap-2"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" />{t}</li>)}</ul>
            <div className="mt-6 space-y-4 border-t border-line pt-6">
              <Field f={{ name: 'terms', type: 'checkbox', label: 'I have read and agree to the hire terms and conditions.', required: true }} register={register} error={errors.terms?.message} idPrefix="checkout" />
              <Field f={{ name: 'marketing', type: 'checkbox', label: 'Send me occasional offers and news from All in One Event Hire (optional).' }} register={register} idPrefix="checkout" />
            </div>
          </div>
        </div>
        <div className="lg:col-span-4">
          <div className="space-y-6 lg:sticky lg:top-32">
            <div className="rounded-3xl bg-white p-7 shadow-card">
              <h2 className="text-xl font-bold">Review your hire</h2>
              <ul className="mt-4 space-y-2 text-[0.95rem]">
                {basket.orderItems.map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{l.qty} × {l.name}</span><span className="font-semibold">{formatEUR(l.lineTotalExVatCents)}</span></li>)}
                {basket.quoteItems.map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{l.qty} × {l.name}</span><span className="text-sm text-muted">quote</span></li>)}
              </ul>
              <p className="mt-4 flex gap-2 border-t border-line pt-4 text-sm"><Icon name="calendar" size={18} className="shrink-0 text-gold-600" /> {formatYmd(basket.hireStart)} – {formatYmd(basket.hireEnd)} ({basket.hireDays} day{basket.hireDays === 1 ? '' : 's'}) · {basket.fulfilment === 'delivery' ? `Delivery, Co. ${basket.deliveryCounty}` : 'Collection from Wexford'}</p>
              <Link href="/basket/" className="link-arrow mt-3 text-sm">Change</Link>
            </div>
            <BasketSummary charges={basket.charges} quoteCount={basket.quoteItems.length}>
              <Button type="submit" loading={isSubmitting || redirecting} className="mt-6 w-full">{basket.charges.payment.mode === 'request' ? 'Send order request' : basket.charges.payment.mode === 'deposit' ? `Continue to pay ${formatEUR(basket.charges.payment.amountCents)} deposit` : `Continue to pay ${formatEUR(basket.charges.payment.amountCents)}`}</Button>
              <p className="mt-4 text-center text-xs text-muted">
                {basket.charges.payment.mode === 'request' ? basket.charges.payment.reason : 'You’ll pay on our payment provider’s secure page — we never see or store your card details. The office then confirms availability.'}
              </p>
            </BasketSummary>
          </div>
        </div>
      </form>
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <>
      <header className="bg-ivory"><div className="container-x py-12 lg:py-16"><p className="eyebrow">Order online</p><h1 className="text-h1 mt-3">Checkout</h1></div></header>
      <section className="section-tight bg-stone/60"><div className="container-x">{children}</div></section>
    </>
  );
}
