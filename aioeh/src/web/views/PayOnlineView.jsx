'use client';
import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { payOnlineSchema, IRISH_COUNTIES } from '#shared/commerce';
import { BlockRenderer } from '@/web/blocks/BlockRenderer.jsx';
import { paymentsApi } from '@/web/lib/api/services.js';
import { toApiError } from '@/web/lib/api/client.js';
import { useSite } from '@/web/hooks/site.js';
import { Field } from '@/web/components/forms/DynamicForm.jsx';
import { Alert } from '@/web/components/ui/States.jsx';
import { Button } from '@/web/components/ui/Button.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';




const FIELDS = (hint) => [
  { name: 'reference', type: 'text', label: 'Reference number', required: true, width: 'half', placeholder: 'AIO…', help: hint },
  { name: 'amount', type: 'number', label: 'Amount to pay (€)', required: true, width: 'half', placeholder: '100.00' },
  { name: 'name', type: 'text', label: 'Full name', required: true, width: 'half', autocomplete: 'name' },
  { name: 'email', type: 'email', label: 'Email address', required: true, width: 'half', autocomplete: 'email' },
  { name: 'phone', type: 'tel', label: 'Phone', required: true, width: 'half', autocomplete: 'tel' },
  { name: 'address', type: 'text', label: 'Address', required: true, width: 'half', autocomplete: 'street-address' },
  { name: 'town', type: 'text', label: 'Town', required: true, width: 'half', autocomplete: 'address-level2' },
  { name: 'county', type: 'select', label: 'County', required: true, width: 'half', options: IRISH_COUNTIES },
  { name: 'eircode', type: 'eircode', label: 'Eircode', required: true, width: 'half', autocomplete: 'postal-code' },
  { name: 'message', type: 'textarea', label: 'Message', width: 'full' },
];

export default function PayOnlineView({ data: loaderData }) {
  const { page, config } = loaderData;
  const boot = useSite();
  const pay = { ...boot.payments, ...config };
  const idem = useRef(null);
  const [serverError, setServerError] = useState(null);
  const [redirecting, setRedirecting] = useState(false);
  const schema = useMemo(() => payOnlineSchema(pay), [pay]);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { reference: '', amount: '', name: '', email: '', phone: '', address: '', town: '', county: '', eircode: '', message: '' },
    mode: 'onTouched',
  });
  const onSubmit = async (values) => {
    setServerError(null);
    idem.current = idem.current || crypto.randomUUID();
    try {
      const r = await paymentsApi.start(values, idem.current);
      setRedirecting(true);
      window.location.assign(r.redirectUrl);
    } catch (e) {
      const err = toApiError(e);
      Object.entries(err.fieldErrors).forEach(([k, m]) => setError(k, { message: m }));
      setServerError(err.message);
    }
  };
  return (
    <>
      <BlockRenderer blocks={page.blocks} breadcrumbs={page.breadcrumbs} />
      <section className="section bg-white">
        <div className="container-x grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-8">
            {config.mode === 'legacy' && config.legacyUrl ? (
              // Existing payment flow stays live until the replacement provider is tested and approved.
              <div className="rounded-3xl border border-line p-7 sm:p-8">
                <h2 className="text-h3">Pay against your AIO reference</h2>
                <p className="mt-3 text-[0.98rem]">Have your reference number (beginning with AIO) and the amount ready. You’ll continue to our secure payment form, where you enter your details and pay by card.</p>
                <a href={config.legacyUrl} className="btn btn-primary mt-6" rel="noopener"><Icon name="card" size={18} /> Continue to secure payment</a>
                <p className="mt-4 text-sm text-muted">Prefer to pay by phone? Call <a href={boot.site.phone.href} className="font-semibold text-brand-700">{boot.site.phone.display}</a>.</p>
              </div>
            ) : config.mode !== 'provider' ? (
              <Alert tone="info" title="Online card payments are temporarily unavailable">
                Please call the office on <a href={boot.site.phone.href} className="font-semibold underline">{boot.site.phone.display}</a> to pay by card over the phone, or contact us for bank transfer details.
              </Alert>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} noValidate>
                {serverError && <Alert className="mb-6" title="Payment could not be started">{serverError}</Alert>}
                <div className="grid gap-5 sm:grid-cols-2">
                  {FIELDS(pay.referenceHint).map((f) => <Field key={f.name} f={f} register={register} error={errors[f.name]?.message} idPrefix="pay" />)}
                </div>
                <Button type="submit" loading={isSubmitting || redirecting} className="mt-8">
                  <Icon name="card" size={18} /> Continue to secure payment
                </Button>
                <p className="mt-4 text-sm text-muted">You’ll be taken to our payment provider’s secure page. We never see or store your card details.</p>
              </form>
            )}
          </div>
          <aside className="lg:col-span-4" aria-label="Payment information">
            <div className="space-y-5 rounded-3xl bg-ivory p-7">
              <p className="flex gap-3"><Icon name="shield" className="shrink-0 text-gold-600" /> Secure payment with 3-D Secure authentication.</p>
              <p className="flex gap-3"><Icon name="mail" className="shrink-0 text-gold-600" /> A receipt is emailed to you once your payment is confirmed.</p>
              <p className="flex gap-3"><Icon name="phone" className="shrink-0 text-gold-600" /> Questions about your balance? Call <a href={boot.site.phone.href} className="font-semibold whitespace-nowrap text-brand-700">{boot.site.phone.display}</a>.</p>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
