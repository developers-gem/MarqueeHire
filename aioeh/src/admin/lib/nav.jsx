'use client';
/**
 * CMS navigation on Next.js (next/navigation, next/link). The admin lives under /admin; screens use paths relative to
 * it ("/pages", "/c/products/new"), so every helper adds the prefix. Also provides query-string state, redirects and an
 * unsaved-changes guard (useBlocker) for the editors.
 */
import { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import NextLink from 'next/link';
import { useParams as useNextParams, usePathname, useRouter, useSearchParams as useNextSearchParams } from 'next/navigation';

export const BASE = '/admin';
const STATE_KEY = 'aioeh-admin-nav-state';

/** "/pages?x=1" → "/admin/pages/?x=1" (absolute URLs and already-prefixed paths are left alone). */
export function adminHref(to) {
  const s = String(to ?? '/');
  if (/^(https?:|mailto:|tel:|#)/.test(s) || s.startsWith(`${BASE}/`) || s === BASE) return s;
  const [path, query = ''] = s.split('?');
  const p = path.startsWith('/') ? path : `/${path}`;
  const withSlash = p.endsWith('/') ? p : `${p}/`;
  return `${BASE}${withSlash === '/' ? '/' : withSlash}${query ? `?${query}` : ''}`;
}
/** "/admin/pages/" → "/pages" (what the screens compare against). */
const relative = (pathname) => (pathname || '/').replace(new RegExp(`^${BASE}`), '').replace(/(.)\/$/, '$1') || '/';

export const Link = forwardRef(function Link({ to, href, ...rest }, ref) {
  return <NextLink ref={ref} href={adminHref(to ?? href)} {...rest} />;
});

export const NavLink = forwardRef(function NavLink({ to, end, className, children, ...rest }, ref) {
  const current = relative(usePathname());
  const target = String(to).split('?')[0].replace(/(.)\/$/, '$1');
  const isActive = end || target === '/' ? current === target : current === target || current.startsWith(`${target}/`);
  const cls = typeof className === 'function' ? className({ isActive }) : className;
  return (
    <NextLink ref={ref} href={adminHref(to)} className={cls} aria-current={isActive ? 'page' : undefined} {...rest}>
      {typeof children === 'function' ? children({ isActive }) : children}
    </NextLink>
  );
});

/** Programmatic navigation: navigate('/pages'), navigate(path, { replace: true, state }), navigate(-1). */
export function useNavigate() {
  const router = useRouter();
  return useCallback((to, o = {}) => {
    if (typeof to === 'number') return router.back();
    if (o.state !== undefined) try { sessionStorage.setItem(STATE_KEY, JSON.stringify(o.state)); } catch { /* private mode */ }
    return o.replace ? router.replace(adminHref(to)) : router.push(adminHref(to));
  }, [router]);
}

/** Redirect as a component (e.g. to /login when signed out). */
export function Navigate({ to, replace = false, state }) {
  const navigate = useNavigate();
  useEffect(() => { navigate(to, { replace, state }); }, [navigate, to, replace, state]);
  return null;
}

/** `{ pathname, search, state }` with pathname relative to /admin (state comes from navigate(…, { state })). */
export function useLocation() {
  const pathname = relative(usePathname());
  const sp = useNextSearchParams();
  const [state] = useState(() => { try { const v = sessionStorage.getItem(STATE_KEY); sessionStorage.removeItem(STATE_KEY); return v ? JSON.parse(v) : null; } catch { return null; } });
  const qs = sp?.toString() || '';
  return { pathname, search: qs ? `?${qs}` : '', state };
}

export const useParams = () => useNextParams() || {};

/** `[params, setParams]` — setParams(URLSearchParams | object | fn) replaces the query string without adding history. */
export function useSearchParams() {
  const sp = useNextSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const params = new URLSearchParams(sp?.toString() || '');
  const set = useCallback((next, o = {}) => {
    const cur = new URLSearchParams(window.location.search);
    const value = typeof next === 'function' ? next(cur) : next;
    const qs = new URLSearchParams(value instanceof URLSearchParams ? value : Object.entries(value || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
    const url = `${pathname}${qs ? `?${qs}` : ''}`;
    if (o.replace === false) router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  }, [router, pathname]);
  return [params, set];
}

/**
 * Unsaved-changes guard. `shouldBlock({ currentLocation, nextLocation })` (or a boolean) is checked when an in-app
 * link is clicked; returns `{ state: 'blocked' | 'unblocked', proceed(), reset() }`. Also warns before closing the tab.
 */
export function useBlocker(shouldBlock) {
  const router = useRouter();
  const [pending, setPending] = useState(null);
  const check = useRef(shouldBlock);
  check.current = shouldBlock;
  const decide = (nextPathname) => (typeof check.current === 'function' ? check.current({ currentLocation: { pathname: relative(window.location.pathname) }, nextLocation: { pathname: relative(nextPathname) } }) : Boolean(check.current));

  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target?.closest?.('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (decide(url.pathname)) {
        e.preventDefault();
        e.stopPropagation();
        setPending(url.pathname + url.search);
      }
    };
    const onBeforeUnload = (e) => { if (decide('')) { e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('beforeunload', onBeforeUnload); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    state: pending ? 'blocked' : 'unblocked',
    proceed: () => { const to = pending; setPending(null); if (to) router.push(to); },
    reset: () => setPending(null),
  };
}
