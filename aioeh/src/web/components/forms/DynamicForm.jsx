'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocation } from '@/web/lib/router.jsx';
import { buildFormSchema, isFieldVisible } from '#shared/forms';
import { formsApi } from '../../lib/api/services.js';
import { toApiError } from '../../lib/api/client.js';
import { Alert } from '../ui/States.jsx';
import { Button } from '../ui/Button.jsx';
import { Icon } from '../ui/Icon.jsx';
import { cn } from '../../lib/format.js';

/** One field, rendered from its CMS definition with accessible label/error wiring. */
export function Field({ f, register, error, idPrefix }) {
  const id = `${idPrefix}-${f.name}`;
  const describedBy = [error && `${id}-error`, f.help && `${id}-help`].filter(Boolean).join(' ') || undefined;
  const common = { id, 'aria-invalid': error ? 'true' : 'false', 'aria-describedby': describedBy, 'aria-required': f.required || undefined };
  const label = (
    <span>
      {f.label}
      {f.required ? <span className="text-red-700" aria-hidden="true"> *</span> : <span className="font-normal text-muted"> (optional)</span>}
    </span>
  );
  let control;
  if (f.type === 'textarea') control = <textarea rows={6} className="field-input" placeholder={f.placeholder} {...common} {...register(f.name)} />;
  else if (f.type === 'select')
    control = (
      <select className="field-input appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22 fill=%22none%22 stroke=%22%23463f4e%22 stroke-width=%221.6%22><path d=%22m5 8 5 5 5-5%22/></svg>')] bg-[right_1rem_center] bg-no-repeat pr-12" {...common} {...register(f.name)}>
        <option value="">Please choose…</option>
        {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  else if (f.type === 'radio')
    return (
      <fieldset className={f.width === 'half' ? '' : 'sm:col-span-2'} aria-describedby={describedBy}>
        <legend className="field-label">{label}</legend>
        <div className="flex flex-wrap gap-3">
          {f.options.map((o) => (
            <label key={o} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line bg-white px-4 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
              <input type="radio" value={o} className="h-4 w-4 accent-brand-700" {...register(f.name)} />
              <span className="font-medium text-ink">{o}</span>
            </label>
          ))}
        </div>
        {error && <p id={`${id}-error`} className="field-error">{error}</p>}
      </fieldset>
    );
  else if (f.type === 'checkbox' || f.type === 'consent')
    return (
      <div className="sm:col-span-2">
        <label className="flex cursor-pointer gap-3 text-[0.95rem]">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand-700" {...common} {...register(f.name)} />
          <span>
            {f.label}
            {f.type === 'consent' && <> See our <a href="/privacy-policy/" className="font-semibold text-brand-700 underline underline-offset-2">privacy policy</a>.</>}
          </span>
        </label>
        {error && <p id={`${id}-error`} className="field-error">{error}</p>}
      </div>
    );
  else {
    const type = { eircode: 'text', number: 'number', tel: 'tel', email: 'email', date: 'date' }[f.type] || 'text';
    control = (
      <input type={type} className={cn('field-input', f.type === 'eircode' && 'uppercase')} placeholder={f.placeholder} autoComplete={f.autocomplete} inputMode={f.type === 'number' ? 'numeric' : undefined}
        min={f.type === 'date' ? new Date().toISOString().slice(0, 10) : f.validation?.min} max={f.validation?.max && f.type === 'number' ? f.validation.max : undefined} {...common} {...register(f.name)} />
    );
  }
  return (
    <div className={f.width === 'half' ? '' : 'sm:col-span-2'}>
      <label htmlFor={id} className="field-label">{label}</label>
      {control}
      {f.help && <p id={`${id}-help`} className="field-help">{f.help}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  );
}

/**
 * Renders any CMS form definition (single or multi-step). Validation uses the shared Zod
 * builder per step on the client and the full schema again on the API.
 */
export function DynamicForm({ form, onSuccess, initialValues }) {
  const { search, pathname } = useLocation();
  const [step, setStep] = useState(0);
  const [result, setResult] = useState(null);
  const [serverError, setServerError] = useState(null);
  const top = useRef(null);
  const multi = form.steps.length > 1;
  const isLast = step === form.steps.length - 1;
  const resolver = useMemo(() => zodResolver(buildFormSchema(form, { steps: [step] })), [form, step]);

  const defaults = useMemo(() => {
    const q = new URLSearchParams(search);
    const d = {};
    for (const f of form.steps.flatMap((s) => s.fields)) {
      d[f.name] = f.type === 'checkbox' || f.type === 'consent' ? false : '';
      const pre = q.get(f.name) || (f.name === 'eventType' && q.get('type'));
      if (pre && (!f.options || f.options.includes(pre))) d[f.name] = pre;
      if (f.name === 'message' && q.get('product')) d.message = `I’m interested in: ${q.get('product')}`;
    }
    return { ...d, ...initialValues };
  }, [form, search, initialValues]);

  const { register, handleSubmit, watch, setError, setFocus, formState: { errors, isSubmitting } } = useForm({ resolver, defaultValues: defaults, mode: 'onTouched', shouldFocusError: true });
  const values = watch();
  const fields = form.steps[step].fields.filter((f) => isFieldVisible(f, values));

  useEffect(() => {
    if (step > 0) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [step]);

  const onSubmit = async (data) => {
    setServerError(null);
    if (!isLast) return setStep(step + 1);
    try {
      const utm = Object.fromEntries([...new URLSearchParams(search)].filter(([k]) => k.startsWith('utm_')));
      const r = await formsApi.submit(form.key, { ...data, page: pathname, utm, company_website: data.company_website || '' });
      setResult(r);
      window.dataLayer?.push({ event: 'form_submit', form: form.key });
      onSuccess?.(r);
    } catch (e) {
      const err = toApiError(e);
      const entries = Object.entries(err.fieldErrors);
      if (entries.length) {
        const firstStep = form.steps.findIndex((s) => s.fields.some((f) => err.fieldErrors[f.name]));
        if (firstStep >= 0 && firstStep !== step) setStep(firstStep);
        entries.forEach(([k, m]) => setError(k, { message: m }));
        setTimeout(() => setFocus(entries[0][0]), 50);
      }
      setServerError(err.message);
    }
  };

  if (result) {
    return (
      <div role="status" className="rounded-2xl bg-ivory p-8 text-center sm:p-12">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Icon name="tick" size={32} /></span>
        <h3 className="mt-6 text-h3">{result.successTitle}</h3>
        <p className="mx-auto mt-3 max-w-md text-muted">{result.successMessage}</p>
      </div>
    );
  }

  const idPrefix = `form-${form.key}`;
  return (
    <form ref={top} onSubmit={handleSubmit(onSubmit)} noValidate aria-describedby={serverError ? `${idPrefix}-error` : undefined} className="scroll-mt-32">
      {multi && (
        <ol className="mb-8 grid gap-2" style={{ gridTemplateColumns: `repeat(${form.steps.length}, minmax(0, 1fr))` }} aria-label="Form progress">
          {form.steps.map((s, i) => (
            <li key={s.title} aria-current={i === step ? 'step' : undefined}>
              <span className={cn('block h-1 rounded-full transition', i <= step ? 'bg-brand-700' : 'bg-line')} />
              <span className={cn('mt-2 block text-xs font-semibold sm:text-sm', i === step ? 'text-ink' : 'text-muted')}>
                <span className="sr-only">Step {i + 1} of {form.steps.length}: </span>{s.title}
              </span>
            </li>
          ))}
        </ol>
      )}
      {serverError && <Alert className="mb-6" title="We couldn’t send your form"><span id={`${idPrefix}-error`}>{serverError}</span></Alert>}
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="sr-only">{form.steps[step].title}</legend>
        {fields.map((f) => <Field key={f.name} f={f} register={register} error={errors[f.name]?.message} idPrefix={idPrefix} />)}
        {/* honeypot – hidden from people and assistive tech */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={`${idPrefix}-hp`}>Leave this field empty</label>
          <input id={`${idPrefix}-hp`} tabIndex={-1} autoComplete="off" {...register('company_website')} />
        </div>
      </fieldset>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {multi && step > 0 && <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}><Icon name="chevron-left" size={18} /> Back</Button>}
        <Button type="submit" loading={isSubmitting}>
          {isLast ? form.submitLabel : 'Continue'} {!isSubmitting && <Icon name="arrow" size={18} />}
        </Button>
        {multi && <span className="text-sm text-muted">Step {step + 1} of {form.steps.length}</span>}
      </div>
    </form>
  );
}
