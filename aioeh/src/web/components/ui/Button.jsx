'use client';
import Link from 'next/link';
import { cn } from '../../lib/format.js';
import { Icon } from './Icon.jsx';

const isExternal = (href) => /^(https?:|mailto:|tel:)/.test(href || '');

/** CTA from CMS data: { label, href, variant }. Internal links use client-side navigation. */
export function ButtonLink({ href, children, variant = 'primary', size, className, arrow = false, ...rest }) {
  const cls = cn('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className);
  const inner = (
    <>
      {children}
      {arrow && <Icon name="arrow" size={18} />}
    </>
  );
  if (isExternal(href)) {
    const blank = /^https?:/.test(href);
    return <a href={href} className={cls} {...(blank ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>{inner}</a>;
  }
  return <Link href={href} className={cls} {...rest}>{inner}</Link>;
}

export function CtaGroup({ ctas = [], className, center = false }) {
  if (!ctas.length) return null;
  return (
    <div className={cn('flex flex-wrap gap-3', center && 'justify-center', className)}>
      {ctas.map((c, i) => (
        <ButtonLink key={c.href + i} href={c.href} variant={c.variant || (i === 0 ? 'primary' : 'secondary')} arrow={i === 0}>
          {c.label}
        </ButtonLink>
      ))}
    </div>
  );
}

export function Button({ variant = 'primary', size, className, loading, children, ...rest }) {
  return (
    <button className={cn('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)} aria-busy={loading || undefined} disabled={loading || rest.disabled} {...rest}>
      {loading && <Icon name="spinner" size={18} className="animate-spin" />}
      {children}
    </button>
  );
}
