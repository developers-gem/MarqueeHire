// @ts-check
/**
 * Generic WordPress URL patterns that cannot be listed one by one (pagination, date archives).
 * Pure function — the web server calls it after exact/prefix redirect rules miss, passing a lookup into those rules,
 * so the result is always a SINGLE hop to the final URL (never a chain through another redirect).
 *
 *   /news/page/3/            → /news/?page=3                     (paginated listing kept)
 *   /shop/page/2/            → /product-hire/?page=2              (base resolved through its own rule)
 *   /category/blog/page/2/   → /news/?page=2
 *   /testimonial/page/4/     → /testimonials/                    (target not paginated → listing)
 *   /page/2/                 → /news/                            (WP "home" pagination = old blog)
 *   /2019/  /2019/05/  /2019/05/14/ → /news/                     (date archives)
 *
 * @param {string} path decoded request path (no query)
 * @param {(p: string) => ({ to: string|null, code: number } | null | undefined)} lookup rule for an exact path
 * @returns {{ to: string|null, code: 301|410, rule: string } | null}
 */
export function wordpressPatternRedirect(path, lookup) {
  const PAGINATED = /^\/(news|product-hire)(\/[a-z0-9-]+)?\/$/;
  const paged = /^(.*\/)page\/(\d{1,4})\/?$/.exec(path);
  if (paged) {
    const base = paged[1];
    const n = Number(paged[2]);
    const hit = lookup(base);
    if (hit?.code === 410) return { to: null, code: 410, rule: 'wp-pagination' };
    // WordPress serves the static homepage again at /page/N/ — not a real listing page
    if (base === '/') return { to: '/news/', code: 301, rule: 'wp-pagination' };
    let target = hit ? hit.to : base;
    if (!target || target === '/') target = '/news/';
    const [p, q] = target.split('?');
    const page = n > 1 && PAGINATED.test(p) ? `page=${n}` : '';
    return { to: page ? `${p}?${q ? `${q}&` : ''}${page}` : target, code: 301, rule: 'wp-pagination' };
  }
  if (/^\/(19|20)\d{2}\/((0[1-9]|1[0-2])\/((0[1-9]|[12]\d|3[01])\/)?)?$/.test(path)) return { to: '/news/', code: 301, rule: 'wp-date-archive' };
  return null;
}
