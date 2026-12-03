'use client';
import Link from 'next/link';
import { Icon } from './Icon.jsx';
import { cn } from '../../lib/format.js';

export function Breadcrumbs({ items = [], light = false, className }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label="Breadcrumb" className={cn('text-sm', className)}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={c.href} className="flex items-center gap-1.5">
              {last ? (
                <span aria-current="page" className={cn('line-clamp-1 font-medium', light ? 'text-white' : 'text-ink')}>{c.label}</span>
              ) : (
                <>
                  <Link href={c.href} className={cn('transition hover:underline', light ? 'text-white/75 hover:text-white' : 'text-muted hover:text-brand-700')}>{c.label}</Link>
                  <Icon name="chevron-right" size={14} className={light ? 'text-white/50' : 'text-muted/60'} />
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
