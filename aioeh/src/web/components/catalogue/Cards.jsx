'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Img } from '../ui/Img.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Price } from '../ui/Price.jsx';
import { useBasket } from '../../hooks/basket.jsx';
import { cn } from '../../lib/format.js';

export function CategoryCard({ c, sizes = '(min-width:1024px) 25vw, 50vw' }) {
  return (
    <Link href={c.href} className="img-zoom group flex h-full flex-col overflow-hidden rounded-2xl bg-ivory transition hover:shadow-card">
      <div className="relative aspect-square overflow-hidden bg-white">
        <Img media={c.image} fill sizes={sizes} contain />
      </div>
      <div className="flex flex-1 items-center justify-between gap-3 p-5">
        <div>
          <h3 className="text-lg font-bold text-ink group-hover:text-brand-700">{c.name}</h3>
          <p className="text-sm text-muted">{c.count} {c.count === 1 ? 'item' : 'items'}</p>
        </div>
        <Icon name="arrow" size={18} className="text-brand-700 transition group-hover:translate-x-1" />
      </div>
    </Link>
  );
}

export function QuantityStepper({ value, onChange, min = 1, max = 9999, label = 'Quantity', id }) {
  const set = (v) => onChange(Math.max(min, Math.min(max, Number.isFinite(v) ? v : min)));
  return (
    <div className="inline-flex h-12 items-center rounded-full border border-line bg-white">
      <button type="button" onClick={() => set(value - 1)} disabled={value <= min} className="grid h-12 w-11 place-items-center rounded-l-full text-ink hover:bg-stone disabled:opacity-40" aria-label={`Decrease ${label.toLowerCase()}`}><Icon name="minus" size={16} /></button>
      <label htmlFor={id} className="sr-only">{label}</label>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => set(parseInt(e.target.value, 10))} className="h-12 w-16 [appearance:textfield] bg-transparent text-center font-semibold text-ink outline-none [&::-webkit-inner-spin-button]:appearance-none" />
      <button type="button" onClick={() => set(value + 1)} disabled={value >= max} className="grid h-12 w-11 place-items-center rounded-r-full text-ink hover:bg-stone disabled:opacity-40" aria-label={`Increase ${label.toLowerCase()}`}><Icon name="plus" size={16} /></button>
    </div>
  );
}

export const productModeOf = (p) => p.mode || (p.purchasable ? 'order' : 'quote');

/** Availability badge — every booking is confirmed by the office, so "available" is the quiet default. */
export function AvailabilityBadge({ p, className }) {
  const a = p.availability || 'available';
  if (a === 'available') return null;
  const tone = { limited: 'bg-gold-100 text-gold-700', on_request: 'bg-brand-50 text-brand-800', unavailable: 'bg-stone text-muted' }[a];
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', tone, className)}>{{ limited: 'Limited stock', on_request: 'On request', unavailable: 'Unavailable' }[a]}</span>;
}

export function AddToBasket({ product, compact = false }) {
  const basket = useBasket();
  const mode = productModeOf(product);
  const min = product.minQty || 1;
  const [qty, setQty] = useState(min);
  const [state, setState] = useState({ busy: false, error: null });
  if (mode === 'unavailable') {
    return compact ? <span className="btn btn-secondary btn-sm w-full opacity-60" aria-disabled="true">Unavailable</span>
      : <div><p className="font-semibold text-ink">Currently unavailable</p><Link href={`/contact-us/?product=${encodeURIComponent(product.name)}`} className="link-arrow mt-2 text-sm">Ask about alternatives <Icon name="arrow" size={14} /></Link></div>;
  }
  const label = mode === 'quote' ? 'Add to quote request' : 'Add to basket';
  const add = async () => {
    setState({ busy: true, error: null });
    const r = await basket.add(product, qty);
    setState({ busy: false, error: r.ok ? null : r.error.message });
  };
  if (compact) {
    return (
      <button type="button" onClick={add} disabled={state.busy} className={cn('btn btn-sm w-full', mode === 'quote' ? 'btn-secondary' : 'btn-primary')} aria-label={`${label}: ${product.name}`}>
        {state.busy ? <Icon name="spinner" size={16} className="animate-spin" /> : <Icon name="basket" size={16} />} {mode === 'quote' ? 'Add to quote' : 'Add to basket'}
      </button>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <QuantityStepper id={`qty-${product.id}`} value={qty} onChange={setQty} min={min} max={product.maxQty || 9999} />
        <button type="button" onClick={add} disabled={state.busy} className={cn('btn flex-1 sm:flex-none', mode === 'quote' ? 'btn-secondary' : 'btn-primary')}>
          {state.busy ? <Icon name="spinner" size={18} className="animate-spin" /> : <Icon name="basket" size={18} />} {label}
        </button>
      </div>
      {mode === 'quote' && <p className="mt-3 text-sm text-muted">Priced by our office — add it to your basket alongside any other items and we’ll confirm the price with your booking.</p>}
      {(min > 1 || product.maxQty) && <p className="mt-2 text-sm text-muted">{min > 1 ? `Minimum ${min}` : ''}{min > 1 && product.maxQty ? ' · ' : ''}{product.maxQty ? `up to ${product.maxQty} online` : ''}</p>}
      {state.error && <p role="alert" className="field-error">{state.error}</p>}
    </div>
  );
}

export function ProductCard({ p, showAdd = true, headingLevel: H = 'h3' }) {
  const isPkg = p.kind === 'package';
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-card transition hover:shadow-lift">
      <div className={cn('img-zoom relative overflow-hidden', isPkg ? 'aspect-[4/3]' : 'aspect-square bg-white')}>
        <Img media={p.image} fill sizes="(min-width:1280px) 22vw, (min-width:640px) 33vw, 50vw" contain={!isPkg} />
        {isPkg && <span className="absolute top-4 left-4 rounded-full bg-gold-300 px-3 py-1 text-xs font-bold tracking-wide text-night uppercase">Package</span>}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        {p.category && <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">{p.category.name}</p>}
        <H className="text-[1.05rem] leading-snug font-bold text-ink group-hover:text-brand-700">
          <Link href={p.href} className="after:absolute after:inset-0">{p.name}</Link>
        </H>
        <div className="mt-auto">
          <AvailabilityBadge p={p} className="mb-2" />
          <Price unit={productModeOf(p) === 'order' ? p.pricingUnitLabel : undefined} exVat={p.priceExVatCents} incVat={p.priceIncVatCents} onRequest={productModeOf(p) !== 'order'} />
        </div>
        {showAdd && <div className="relative z-10"><AddToBasket product={p} compact /></div>}
      </div>
    </article>
  );
}
