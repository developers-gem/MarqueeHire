'use client';
import { useState } from 'react';
import { useLocation } from '@/web/lib/router.jsx';
import { PHONE_RE } from '#shared/forms';
import { formsApi } from '../../lib/api/services.js';
import { toApiError } from '../../lib/api/client.js';
import { Alert } from '../ui/States.jsx';
import { Button } from '../ui/Button.jsx';
import { Icon } from '../ui/Icon.jsx';

const TOPICS = [
  'Marquee hire',
  'Product hire / orders',
  'Payments',
  'Showroom visit',
  'Careers',
  'Something else',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateField(name, value) {
  if (name === 'name') {
    const v = String(value || '').trim();
    if (!v) return 'Full name is required';
    if (v.length > 120) return 'Maximum 120 characters';
  }
  if (name === 'email') {
    const v = String(value || '').trim();
    if (!v) return 'Email address is required';
    if (!EMAIL_RE.test(v)) return 'Enter a valid email address';
  }
  if (name === 'phone') {
    const v = String(value || '').trim();
    if (v && !PHONE_RE.test(v)) return 'Enter a valid phone number';
  }
  if (name === 'topic') {
    if (!TOPICS.includes(value)) return 'What is it about? is required';
  }
  if (name === 'message') {
    const v = String(value || '').trim();
    if (!v) return 'Message is required';
    if (v.length < 10) return 'Minimum 10 characters';
    if (v.length > 4000) return 'Maximum 4000 characters';
  }
  if (name === 'consent') {
    if (value !== true) return 'Please confirm to continue';
  }
  return '';
}

function validateAll(values) {
  const nextErrors = {};
  for (const key of ['name', 'email', 'phone', 'topic', 'message', 'consent']) {
    const msg = validateField(key, values[key]);
    if (msg) nextErrors[key] = msg;
  }
  return nextErrors;
}

/** Standalone Contact Us form (/contact-us/) using plain React state (no form hooks). */
export function ContactForm({ form, onSuccess }) {
  const { search, pathname } = useLocation();

  const [values, setValues] = useState(() => {
    const q = new URLSearchParams(search);
    const topicParam = q.get('topic');
    return {
      name: q.get('name') || '',
      email: q.get('email') || '',
      phone: q.get('phone') || '',
      topic: topicParam && TOPICS.includes(topicParam) ? topicParam : '',
      message: q.get('product') ? `I’m interested in: ${q.get('product')}` : '',
      consent: false,
      company_website: '',
    };
  });

  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [result, setResult] = useState(null);

  const handleChange = (e) => {
    const { name, type, value, checked } = e.target;
    const nextValue = type === 'checkbox' ? checked : value;
    setValues((prev) => ({ ...prev, [name]: nextValue }));

    if (touched[name] || errors[name]) {
      const msg = validateField(name, nextValue);
      setErrors((prev) => {
        const copy = { ...prev };
        if (msg) copy[name] = msg;
        else delete copy[name];
        return copy;
      });
    }
  };

  const handleBlur = (e) => {
    const { name, type, value, checked } = e.target;
    const nextValue = type === 'checkbox' ? checked : value;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const msg = validateField(name, nextValue);
    setErrors((prev) => {
      const copy = { ...prev };
      if (msg) copy[name] = msg;
      else delete copy[name];
      return copy;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError(null);

    const validationErrors = validateAll(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setTouched({ name: true, email: true, phone: true, topic: true, message: true, consent: true });
      const firstKey = Object.keys(validationErrors)[0];
      document.getElementById(`form-contact-${firstKey}`)?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const utm = Object.fromEntries([...new URLSearchParams(search)].filter(([k]) => k.startsWith('utm_')));
      const res = await formsApi.submit('contact', {
        ...values,
        name: values.name.trim(),
        email: values.email.trim(),
        phone: values.phone.trim(),
        message: values.message.trim(),
        page: pathname,
        utm,
        company_website: values.company_website || '',
      });
      setResult(res);
      window.dataLayer?.push({ event: 'form_submit', form: 'contact' });
      onSuccess?.(res);
    } catch (errObj) {
      const err = toApiError(errObj);
      const entries = Object.entries(err.fieldErrors);
      if (entries.length) {
        setErrors(err.fieldErrors);
        setTimeout(() => document.getElementById(`form-contact-${entries[0][0]}`)?.focus(), 50);
      }
      setServerError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (result) {
    return (
      <div role="status" className="rounded-2xl bg-ivory p-8 text-center sm:p-12">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <Icon name="tick" size={32} />
        </span>
        <h3 className="mt-6 text-h3">{result.successTitle}</h3>
        <p className="mx-auto mt-3 max-w-md text-muted">{result.successMessage}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-describedby={serverError ? 'form-contact-error' : undefined}
      className="scroll-mt-32"
    >
      {serverError && (
        <Alert className="mb-6" title="We couldn’t send your form">
          <span id="form-contact-error">{serverError}</span>
        </Alert>
      )}

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="sr-only">Your message</legend>

        {/* Full name */}
        <div>
          <label htmlFor="form-contact-name" className="field-label">
            Full name <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <input
            id="form-contact-name"
            name="name"
            type="text"
            autoComplete="name"
            className="field-input"
            value={values.name}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-invalid={errors.name ? 'true' : 'false'}
            aria-describedby={errors.name ? 'form-contact-name-error' : undefined}
            aria-required="true"
          />
          {errors.name && <p id="form-contact-name-error" className="field-error">{errors.name}</p>}
        </div>

        {/* Email address */}
        <div>
          <label htmlFor="form-contact-email" className="field-label">
            Email address <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <input
            id="form-contact-email"
            name="email"
            type="email"
            autoComplete="email"
            className="field-input"
            value={values.email}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-invalid={errors.email ? 'true' : 'false'}
            aria-describedby={errors.email ? 'form-contact-email-error' : undefined}
            aria-required="true"
          />
          {errors.email && <p id="form-contact-email-error" className="field-error">{errors.email}</p>}
        </div>

        {/* Phone number */}
        <div>
          <label htmlFor="form-contact-phone" className="field-label">
            Phone number <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="form-contact-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            className="field-input"
            value={values.phone}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-invalid={errors.phone ? 'true' : 'false'}
            aria-describedby={errors.phone ? 'form-contact-phone-error' : undefined}
          />
          {errors.phone && <p id="form-contact-phone-error" className="field-error">{errors.phone}</p>}
        </div>

        {/* What is it about? */}
        <div>
          <label htmlFor="form-contact-topic" className="field-label">
            What is it about? <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <select
            id="form-contact-topic"
            name="topic"
            className="field-input appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22 fill=%22none%22 stroke=%22%23463f4e%22 stroke-width=%221.6%22><path d=%22m5 8 5 5 5-5%22/></svg>')] bg-[right_1rem_center] bg-no-repeat pr-12"
            value={values.topic}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-invalid={errors.topic ? 'true' : 'false'}
            aria-describedby={errors.topic ? 'form-contact-topic-error' : undefined}
            aria-required="true"
          >
            <option value="">Please choose…</option>
            {TOPICS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          {errors.topic && <p id="form-contact-topic-error" className="field-error">{errors.topic}</p>}
        </div>

        {/* Message */}
        <div className="sm:col-span-2">
          <label htmlFor="form-contact-message" className="field-label">
            Message <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <textarea
            id="form-contact-message"
            name="message"
            rows={6}
            className="field-input"
            value={values.message}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-invalid={errors.message ? 'true' : 'false'}
            aria-describedby={errors.message ? 'form-contact-message-error' : undefined}
            aria-required="true"
          />
          {errors.message && <p id="form-contact-message-error" className="field-error">{errors.message}</p>}
        </div>

        {/* Consent */}
        <div className="sm:col-span-2">
          <label className="flex cursor-pointer gap-3 text-[0.95rem]">
            <input
              id="form-contact-consent"
              name="consent"
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-brand-700"
              checked={values.consent}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={errors.consent ? 'true' : 'false'}
              aria-describedby={errors.consent ? 'form-contact-consent-error' : undefined}
              aria-required="true"
            />
            <span>
              I agree that All in One Event Hire may use these details to respond to my message, as described in the privacy policy. See our{' '}
              <a href="/privacy-policy/" className="font-semibold text-brand-700 underline underline-offset-2">
                privacy policy
              </a>.
            </span>
          </label>
          {errors.consent && <p id="form-contact-consent-error" className="field-error">{errors.consent}</p>}
        </div>

        {/* Honeypot – hidden from people and assistive tech */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="form-contact-hp">Leave this field empty</label>
          <input
            id="form-contact-hp"
            name="company_website"
            tabIndex={-1}
            autoComplete="off"
            value={values.company_website}
            onChange={handleChange}
          />
        </div>
      </fieldset>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button type="submit" loading={isSubmitting}>
          {form?.submitLabel || 'Send message'} {!isSubmitting && <Icon name="arrow" size={18} />}
        </Button>
      </div>
    </form>
  );
}
