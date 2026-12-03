'use client';
import { useEffect, useRef } from 'react';

/**
 * Subtle scroll reveal. Progressive enhancement only: SSR HTML is always fully visible
 * (crawlers, no-JS, failed hydration). After mount, elements still below the fold are marked
 * `data-pending` (hidden) and revealed as they scroll into view.
 */
export function Reveal({ as: Tag = 'div', delay = 0, className, children, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.95) return; // already visible: never hide it
    el.setAttribute('data-pending', '');
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.removeAttribute('data-pending'); io.unobserve(e.target); } }),
      { rootMargin: '0px 0px -6% 0px', threshold: 0.05 },
    );
    io.observe(el);
    return () => { io.disconnect(); el.removeAttribute('data-pending'); };
  }, []);
  return (
    <Tag ref={ref} data-reveal="" style={delay ? { '--reveal-delay': `${delay}ms` } : undefined} className={className} {...rest}>
      {children}
    </Tag>
  );
}
