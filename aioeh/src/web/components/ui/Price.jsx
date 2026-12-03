'use client';
import { formatEUR, cn } from '../../lib/format.js';

/** Ex-VAT price with inc-VAT alongside (matches current site convention), or "Price on request". */
export function Price({ exVat, incVat, onRequest, unit, size = 'md', className }) {
  if (onRequest || exVat == null) return <p className={cn('font-semibold text-ink', className)}>Price on request</p>;
  return (
    <p className={cn('flex flex-wrap items-baseline gap-x-2', className)}>
      <span className={cn('font-bold tracking-tight text-ink', size === 'lg' ? 'text-3xl' : 'text-lg')}>{formatEUR(exVat)}</span>
      <span className="text-sm text-muted">ex VAT</span>
      <span className="text-sm text-muted">· {formatEUR(incVat)} inc VAT</span>
      {unit && <span className="w-full text-sm text-muted">{unit}</span>}
    </p>
  );
}
