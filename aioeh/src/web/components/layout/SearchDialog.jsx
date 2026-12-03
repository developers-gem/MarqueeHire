'use client';
import { useEffect, useRef } from 'react';
import { Form } from '@/web/lib/router.jsx';
import { Icon } from '../ui/Icon.jsx';

export function SearchDialog({ open, onClose }) {
  const input = useRef(null);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] bg-night/60 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Search the site" className="bg-white shadow-lift" onClick={(e) => e.stopPropagation()}>
        <Form action="/search" method="get" onSubmit={onClose} className="container-x flex items-center gap-3 py-6">
          <Icon name="search" size={24} className="text-muted" />
          <label htmlFor="site-search" className="sr-only">Search marquees, products and news</label>
          <input ref={input} id="site-search" name="q" type="search" required minLength={2} placeholder="Search marquees, products, news…" className="min-w-0 flex-1 bg-transparent py-2 text-xl text-ink outline-none placeholder:text-muted/70 sm:text-2xl" />
          <button type="submit" className="btn btn-primary btn-sm">Search</button>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full hover:bg-stone" aria-label="Close search"><Icon name="close" /></button>
        </Form>
      </div>
    </div>
  );
}
