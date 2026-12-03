'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../ui/Icon.jsx';
import { Logo } from './Logo.jsx';
import { cn } from '../../lib/format.js';

/** Off-canvas mobile navigation: focus-trapped dialog, accordion sub-menus, scroll lock, Esc to close. */
export function MobileNav({ open, onClose, boot, pathname }) {
  const { site, header, menus } = boot;
  const panel = useRef(null);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const opener = document.activeElement;
    panel.current?.querySelector('button')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const f = panel.current?.querySelectorAll('a[href], button');
      if (!f?.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);

  const groups = menus.header.map((item) => ({
    ...item,
    links: item.mega ? item.mega.columns.flatMap((c) => c.items) : item.children || null,
  }));

  return (
    <div className={cn('fixed inset-0 z-[80] xl:hidden', open ? 'visible' : 'invisible')} aria-hidden={!open}>
      <div className={cn('absolute inset-0 bg-night/60 backdrop-blur-sm transition-opacity duration-300', open ? 'opacity-100' : 'opacity-0')} onClick={onClose} />
      <div id="mobile-nav" ref={panel} role="dialog" aria-modal="true" aria-label="Menu"
        className={cn('absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-lift transition-transform duration-500', open ? 'translate-x-0' : 'translate-x-full')}
        style={{ transitionTimingFunction: 'var(--ease-out-expo)' }}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <Logo site={site} compact />
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full hover:bg-stone" aria-label="Close menu"><Icon name="close" size={24} /></button>
        </div>
        <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-5 py-4">
          <ul className="divide-y divide-line">
            <li><Link href="/" className="block py-4 text-lg font-bold text-ink" onClick={onClose}>Home</Link></li>
            {groups.map((g, i) => (
              <li key={g.href}>
                {g.links ? (
                  <>
                    <button type="button" className="flex w-full items-center justify-between py-4 text-left text-lg font-bold text-ink" aria-expanded={expanded === i} aria-controls={`mnav-${i}`} onClick={() => setExpanded(expanded === i ? null : i)}>
                      {g.label}
                      <Icon name="chevron-down" className={cn('transition-transform', expanded === i && 'rotate-180')} />
                    </button>
                    <ul id={`mnav-${i}`} hidden={expanded !== i} className="space-y-1 pb-4">
                      <li><Link href={g.href} onClick={onClose} className="block rounded-lg px-3 py-2 font-semibold text-brand-700">All {g.label.toLowerCase()}</Link></li>
                      {g.links.map((l) => (
                        <li key={l.href}>
                          <Link href={l.href} onClick={onClose} aria-current={pathname === l.href ? 'page' : undefined} className={cn('block rounded-lg px-3 py-2 text-body hover:bg-ivory', pathname === l.href && 'bg-ivory font-semibold text-brand-700')}>{l.label}</Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <Link href={g.href} onClick={onClose} aria-current={pathname === g.href ? 'page' : undefined} className="block py-4 text-lg font-bold text-ink">{g.label}</Link>
                )}
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-3 border-t border-line bg-ivory p-5">
          <Link href={header.cta.href} onClick={onClose} className="btn btn-primary w-full">{header.cta.label}</Link>
          <div className="grid grid-cols-2 gap-3">
            <a href={site.phone.href} className="btn btn-secondary btn-sm"><Icon name="phone" size={16} /> Call us</a>
            <Link href="/pay-online/" onClick={onClose} className="btn btn-secondary btn-sm"><Icon name="card" size={16} /> Pay online</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
