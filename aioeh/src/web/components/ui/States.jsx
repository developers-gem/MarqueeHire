'use client';
import { Icon } from './Icon.jsx';
import { cn } from '../../lib/format.js';
import { ButtonLink } from './Button.jsx';

export function Spinner({ label = 'Loading…', className }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-3 py-12 text-muted', className)}>
      <Icon name="spinner" size={22} className="animate-spin text-brand-600" />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-xl bg-stone', className)} aria-hidden="true" />;
}

export function Alert({ tone = 'error', title, children, className }) {
  const tones = { error: 'border-red-200 bg-red-50 text-red-900', success: 'border-emerald-200 bg-emerald-50 text-emerald-900', info: 'border-brand-200 bg-brand-50 text-brand-900', warning: 'border-amber-200 bg-amber-50 text-amber-900' };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-xl border p-4 text-sm', tones[tone], className)}>
      <Icon name={tone === 'success' ? 'check' : tone === 'error' ? 'alert' : 'info'} size={20} className="mt-0.5 shrink-0" />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? 'mt-1' : ''}>{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, text, cta }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-ivory px-6 py-16 text-center">
      <h2 className="text-h3">{title}</h2>
      {text && <p className="mx-auto mt-3 max-w-md text-muted">{text}</p>}
      {cta && <ButtonLink href={cta.href} variant="primary" className="mt-6">{cta.label}</ButtonLink>}
    </div>
  );
}
