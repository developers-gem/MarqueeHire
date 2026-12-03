'use client';
import Link from 'next/link';
import { cn } from '../../lib/format.js';

export function Logo({ site, light = false, className, compact = false }) {
  return (
    <Link href="/" className={cn('group flex shrink-0 items-center gap-3', className)} aria-label={`${site?.name || 'All in One Event Hire'} — home`}>
      <img src={site?.logo?.src || '/media/brand/logo.svg'} alt="" width="160" height="160" className={cn('h-auto transition-all duration-500', compact ? 'w-11 sm:w-12' : 'w-12 sm:w-14')} />
      <span className={cn('hidden leading-tight sm:block xl:hidden', light ? 'text-white' : 'text-ink')}>
        <span className="block text-[1.05rem] font-bold tracking-tight">{site?.name || 'All in One Event Hire'}</span>
        <span className={cn('block text-[0.68rem] font-semibold uppercase tracking-[0.16em]', light ? 'text-white/70' : 'text-muted')}>{site?.tagline}</span>
      </span>
    </Link>
  );
}
