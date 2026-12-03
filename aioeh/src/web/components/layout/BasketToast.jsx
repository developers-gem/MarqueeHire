'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { Icon } from '../ui/Icon.jsx';
import { useBasket } from '../../hooks/basket.jsx';

export function BasketToast() {
  const b = useBasket();
  useEffect(() => {
    if (!b?.toast) return;
    const t = setTimeout(() => b.setToast(null), 6000);
    return () => clearTimeout(t);
  }, [b?.toast]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!b?.toast) return null;
  return (
    <div role="status" aria-live="polite" className="fixed top-24 right-4 z-[60] w-[calc(100%-2rem)] max-w-sm animate-fade-up rounded-2xl bg-white p-5 shadow-lift ring-1 ring-black/5">
      <div className="flex gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Icon name="tick" size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">Added to your basket</p>
          <p className="truncate text-sm text-muted">{b.toast.qty} × {b.toast.name}</p>
          <div className="mt-3 flex gap-2">
            <Link href="/basket/" className="btn btn-primary btn-sm" onClick={() => b.setToast(null)}>View basket</Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => b.setToast(null)}>Continue</button>
          </div>
        </div>
        <button type="button" onClick={() => b.setToast(null)} aria-label="Dismiss" className="-mt-1 -mr-1 grid h-9 w-9 place-items-center rounded-full hover:bg-stone"><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}
