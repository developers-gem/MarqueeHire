'use client';
import Link from 'next/link';
import { Icon } from './Icon.jsx';
import { cn } from '../../lib/format.js';

/** Crawlable pagination (real links, ?page=n). */
export function Pagination({ page, pages, basePath, params = {} }) {
  if (pages <= 1) return null;
  const href = (p) => {
    const q = new URLSearchParams({ ...params, ...(p > 1 ? { page: String(p) } : {}) });
    const s = q.toString();
    return `${basePath}${s ? `?${s}` : ''}`;
  };
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav aria-label="Pagination" className="mt-14 flex items-center justify-center gap-2">
      {page > 1 && <Link className="btn btn-secondary btn-sm" href={href(page - 1)} rel="prev"><Icon name="chevron-left" size={16} /> Previous</Link>}
      <ul className="flex items-center gap-1">
        {nums.map((n, i) => (
          <li key={n} className="flex items-center">
            {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
            <Link href={href(n)} aria-current={n === page ? 'page' : undefined} className={cn('grid h-10 min-w-10 place-items-center rounded-full px-3 text-sm font-semibold transition', n === page ? 'bg-brand-700 text-white' : 'text-ink hover:bg-stone')}>{n}</Link>
          </li>
        ))}
      </ul>
      {page < pages && <Link className="btn btn-secondary btn-sm" href={href(page + 1)} rel="next">Next <Icon name="chevron-right" size={16} /></Link>}
    </nav>
  );
}
