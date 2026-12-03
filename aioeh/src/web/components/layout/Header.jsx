'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavLink } from '@/web/lib/router.jsx';
import { Logo } from './Logo.jsx';
import { MobileNav } from './MobileNav.jsx';
import { SearchDialog } from './SearchDialog.jsx';
import { Icon } from '../ui/Icon.jsx';
import { ButtonLink } from '../ui/Button.jsx';
import { Img } from '../ui/Img.jsx';
import { useBasket } from '../../hooks/basket.jsx';
import { cn } from '../../lib/format.js';

/** Thin dark utility bar: phone, email and commerce shortcuts (desktop). */
export function UtilityBar({ site, header }) {
  return (
    <div className="hidden bg-night text-[0.82rem] text-white/75 lg:block">
      <div className="container-x flex h-10 items-center justify-between">
        <div className="flex items-center gap-6">
          <a href={site.phone.href} className="flex items-center gap-2 transition hover:text-white"><Icon name="phone" size={15} /> {site.phone.display}</a>
          <a href={`mailto:${site.email}`} className="flex items-center gap-2 transition hover:text-white"><Icon name="mail" size={15} /> {site.email}</a>
        </div>
        <div className="flex items-center gap-6">
          {header.utilityLinks.map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center gap-2 transition hover:text-white"><Icon name={l.icon} size={15} /> {l.label}</Link>
          ))}
        </div>
      </div>
    </div>
  );
}

function useScrolled(threshold = 24) {
  const [s, set] = useState(false);
  useEffect(() => {
    const on = () => set(window.scrollY > threshold);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [threshold]);
  return s;
}

const isActive = (pathname, item) =>
  pathname === item.href ||
  (item.href !== '/' && pathname.startsWith(item.href)) ||
  item.mega?.columns?.some((c) => c.items.some((i) => pathname.startsWith(i.href))) ||
  item.children?.some((c) => pathname.startsWith(c.href));

function MegaPanel({ item, id, onNavigate }) {
  const { mega } = item;
  return (
    <div id={id} className="absolute inset-x-0 top-full border-t border-line bg-white text-ink shadow-lift">
      <div className="container-x grid gap-10 py-10 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <p className="eyebrow">{item.label}</p>
          <p className="mt-3 text-[0.95rem] text-muted">{mega.intro}</p>
          <Link href={item.href} onClick={onNavigate} className="link-arrow mt-5 text-sm">View all {item.label.toLowerCase()} <Icon name="arrow" size={16} /></Link>
        </div>
        <div className="grid gap-8 sm:grid-cols-2 lg:col-span-5">
          {mega.columns.map((col) => (
            <div key={col.title}>
              <p className="mb-3 text-xs font-semibold tracking-[0.16em] text-muted uppercase">{col.title}</p>
              <ul className="space-y-1">
                {col.items.map((l) => (
                  <li key={l.href}>
                    <NavLink href={l.href} onClick={onNavigate} className={({ isActive: a }) => cn('group block rounded-lg px-3 py-2 -mx-3 transition hover:bg-ivory', a && 'bg-ivory')}>
                      <span className="block font-semibold text-ink group-hover:text-brand-700">{l.label}</span>
                      {l.description && <span className="block text-[0.85rem] text-muted">{l.description}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {mega.feature && (
          <Link href={mega.feature.href} onClick={onNavigate} className="img-zoom group relative block min-h-64 overflow-hidden rounded-2xl lg:col-span-4">
            <Img media={mega.feature.media} fill sizes="400px" />
            <div className="absolute inset-0 bg-gradient-to-t from-night/85 via-night/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white">
              <p className="text-lg font-bold">{mega.feature.title}</p>
              <p className="mt-1 text-sm text-white/80">{mega.feature.text}</p>
              <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-gold-300">Find out more <Icon name="arrow" size={16} /></span>
            </div>
          </Link>
        )}
      </div>
    </div>
  );
}

function Dropdown({ item, id, onNavigate }) {
  return (
    <div id={id} className="absolute top-full left-1/2 w-72 -translate-x-1/2 pt-2">
      <ul className="rounded-2xl border border-line bg-white p-2 text-ink shadow-lift">
        {item.children.map((c) => (
          <li key={c.href}>
            <NavLink href={c.href} onClick={onNavigate} className={({ isActive: a }) => cn('block rounded-xl px-4 py-2.5 text-[0.95rem] font-medium transition hover:bg-ivory hover:text-brand-700', a && 'bg-ivory text-brand-700')}>{c.label}</NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `overlayPaths`: pages that open with a full-bleed image — the header is transparent over them until scrolled. */
export function Header({ boot, overlayPaths = [] }) {
  const { site, header, menus } = boot;
  const pathname = usePathname() || '/';
  const overlay = overlayPaths.includes(pathname);
  const scrolled = useScrolled();
  const basket = useBasket();
  const [open, setOpen] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const timer = useRef(null);
  const navRef = useRef(null);
  const uid = useId();
  const transparent = overlay && !scrolled && !open;

  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    close();
    setMobileOpen(false);
  }, [pathname, close]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close();
    const onClick = (e) => navRef.current && !navRef.current.contains(e.target) && close();
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [close]);

  const hoverOpen = (i) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(i), 90);
  };
  const hoverClose = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(close, 180);
  };

  return (
    <>
      <header
        ref={navRef}
        onMouseLeave={hoverClose}
        className={cn('sticky top-0 z-50 transition-[background-color,box-shadow,color] duration-500', transparent ? 'bg-transparent text-white' : 'bg-white/95 text-ink shadow-[0_1px_0_rgb(0_0_0/0.06),0_10px_30px_-20px_rgb(0_0_0/0.3)] backdrop-blur-md')}
      >
        <div className="container-x flex h-[var(--header-h)] items-center justify-between gap-3 xl:px-6 2xl:gap-6 2xl:px-10">
          <Logo site={site} light={transparent} compact={scrolled} />
          <nav aria-label="Main" className="hidden h-full xl:block">
            <ul className="flex h-full items-center gap-0.5">
              {menus.header.map((item, i) => {
                const hasPanel = Boolean(item.mega || item.children);
                const active = isActive(pathname, item);
                const panelId = `${uid}-panel-${i}`;
                const linkCls = cn(
                  'relative flex h-11 items-center gap-1 rounded-full px-2 text-[0.78rem] font-bold tracking-[0.06em] whitespace-nowrap uppercase transition-colors 2xl:px-3.5 2xl:text-[0.8rem]',
                  transparent ? 'hover:bg-white/10' : 'hover:text-brand-700',
                  active && (transparent ? 'after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:bg-gold-300' : 'text-brand-700 after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:bg-gold-500'),
                );
                return (
                  <li key={item.href} className={cn('flex h-full items-center', !item.mega && 'relative')} onMouseEnter={hasPanel ? () => hoverOpen(i) : close}>
                    {hasPanel ? (
                      <>
                        <button type="button" className={linkCls} aria-expanded={open === i} aria-controls={panelId} onClick={() => setOpen(open === i ? null : i)}>
                          {item.label}
                          <Icon name="chevron-down" size={15} className={cn('transition-transform duration-300', open === i && 'rotate-180')} />
                        </button>
                        {open === i && (item.mega ? <MegaPanel item={item} id={panelId} onNavigate={close} /> : <Dropdown item={item} id={panelId} onNavigate={close} />)}
                      </>
                    ) : (
                      <NavLink href={item.href} className={linkCls}>{item.label}</NavLink>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <button type="button" onClick={() => setSearchOpen(true)} className={cn('grid h-11 w-11 place-items-center rounded-full transition', transparent ? 'hover:bg-white/10' : 'hover:bg-stone')} aria-label="Search">
              <Icon name="search" size={21} />
            </button>
            <Link href="/basket/" className={cn('relative grid h-11 w-11 place-items-center rounded-full transition', transparent ? 'hover:bg-white/10' : 'hover:bg-stone')} aria-label={`Basket, ${basket?.count || 0} items`}>
              <Icon name="basket" size={21} />
              {basket?.count > 0 && <span className="absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold-400 px-1 text-[0.7rem] font-bold text-night">{basket.count > 99 ? '99+' : basket.count}</span>}
            </Link>
            <ButtonLink href={header.cta.href} variant={transparent ? 'light' : 'primary'} size="sm" className="ml-2 hidden md:inline-flex">{header.cta.label}</ButtonLink>
            <button type="button" onClick={() => setMobileOpen(true)} className={cn('grid h-11 w-11 place-items-center rounded-full transition xl:hidden', transparent ? 'hover:bg-white/10' : 'hover:bg-stone')} aria-label="Open menu" aria-expanded={mobileOpen} aria-controls="mobile-nav">
              <Icon name="menu" size={24} />
            </button>
          </div>
        </div>
      </header>
      <MobileNav open={mobileOpen} onClose={() => setMobileOpen(false)} boot={boot} pathname={pathname} />
      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
