'use client';
/**
 * Navigation helpers built on Next.js (next/navigation, next/link, next/form) for the few components that need more
 * than <Link>: active-link styling, the current location, GET forms that navigate client-side, and programmatic
 * submits for auto-applying filters.
 */
import { forwardRef, useTransition } from 'react';
import Link from 'next/link';
import NextForm from 'next/form';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Current location, `{ pathname, search }` (search includes the leading "?" when present). */
export function useLocation() {
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params?.toString() || '';
  return { pathname, search: qs ? `?${qs}` : '' };
}

/** <Link> with `className` / `children` functions receiving `{ isActive }` (exact path match, trailing-slash tolerant). */
export const NavLink = forwardRef(function NavLink({ to, href, className, children, end, ...rest }, ref) {
  const pathname = usePathname() || '';
  const target = String(href ?? to ?? '');
  const norm = (p) => (p.endsWith('/') ? p : `${p}/`);
  const path = target.split(/[?#]/)[0];
  const isActive = end === false ? norm(pathname).startsWith(norm(path)) : norm(pathname) === norm(path);
  const cls = typeof className === 'function' ? className({ isActive }) : className;
  return (
    <Link ref={ref} href={target} className={cls} aria-current={isActive ? 'page' : undefined} {...rest}>
      {typeof children === 'function' ? children({ isActive }) : children}
    </Link>
  );
});

/** GET form that navigates client-side (next/form). `method` is accepted for readability and ignored (always GET). */
export const Form = forwardRef(function Form({ method, ...props }, ref) {
  return <NextForm ref={ref} {...props} />;
});

/** Submits a GET form programmatically (e.g. when a filter select changes) and tracks the navigation. */
export function useSubmit() {
  const router = useRouter();
  const [, start] = useTransition();
  return (form) => {
    const el = form?.form || form;
    const action = el.getAttribute('action') || window.location.pathname;
    const qs = new URLSearchParams();
    for (const [k, v] of new FormData(el)) if (String(v) !== '') qs.append(k, String(v));
    const s = qs.toString();
    start(() => router.push(`${action}${s ? `?${s}` : ''}`, { scroll: false }));
  };
}

/** Navigation state for "loading" styling. Next.js streams route changes; filters stay usable while they load. */
export function useNavigation() {
  return { state: 'idle' };
}
