// @ts-check
/** Catalogue query params from the URL (search, sort, filters, page) — the API validates them again. @param {URLSearchParams} sp */
export function catalogueParams(sp, extra = {}) {
  const g = (k) => sp.get(k) || undefined;
  const num = (k) => (g(k) && Number.isFinite(Number(g(k))) ? Number(g(k)) : undefined);
  const sort = g('sort');
  return {
    ...extra, q: g('q'), sort: ['featured', 'name-asc', 'name-desc', 'price-asc', 'price-desc', 'newest'].includes(sort) ? sort : 'featured',
    page: Math.max(1, Number(g('page')) || 1), limit: 24,
    mode: ['order', 'quote'].includes(g('mode')) ? g('mode') : undefined,
    availability: ['available', 'limited', 'on_request'].includes(g('availability')) ? g('availability') : undefined,
    minPrice: num('min'), maxPrice: num('max'), facets: true,
  };
}
/** Filtered/sorted/searched catalogue views are noindex (only the plain listing and its pages are indexable). */
export const isFilteredView = (p) => Boolean(p.q || p.mode || p.availability || p.minPrice != null || p.maxPrice != null || p.sort !== 'featured');
