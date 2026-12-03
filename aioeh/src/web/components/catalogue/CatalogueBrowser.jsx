'use client';
import Link from 'next/link';
import { Form, useNavigation, useSubmit } from '@/web/lib/router.jsx';
import { ProductCard } from './Cards.jsx';
import { Pagination } from '../ui/Pagination.jsx';
import { EmptyState } from '../ui/States.jsx';
import { Icon } from '../ui/Icon.jsx';
import { cn } from '../../lib/format.js';

const SORTS = [
  ['featured', 'Featured'],
  ['name-asc', 'Name A–Z'],
  ['name-desc', 'Name Z–A'],
  ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low'],
  ['newest', 'Newest'],
];

/** Category navigation + search + sort + product grid. Uses GET forms so every state has a URL. */
export function CatalogueBrowser({ title, basePath, products, params, categories, activeCategory }) {
  const nav = useNavigation();
  const submit = useSubmit();
  const loading = nav.state === 'loading' && nav.location?.pathname === basePath;
  const { items, meta, facets } = products;
  const keep = Object.fromEntries(Object.entries({ q: params.q, sort: params.sort !== 'featured' ? params.sort : undefined, mode: params.mode, availability: params.availability, min: params.minPrice, max: params.maxPrice }).filter(([, v]) => v != null && v !== ''));
  const filtered = Boolean(params.mode || params.availability || params.minPrice != null || params.maxPrice != null);
  const count = (list, v) => list?.find((x) => x.value === v)?.count;

  return (
    <section className="section bg-ivory" aria-labelledby="catalogue-title" id="products">
      <div className="container-x grid gap-10 lg:grid-cols-12">
        <aside className="min-w-0 lg:col-span-3" aria-label="Product categories">
          <nav className="lg:sticky lg:top-32">
            <p className="mb-4 text-xs font-semibold tracking-[0.16em] text-muted uppercase">Categories</p>
            <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
              <li className="shrink-0">
                <Link href="/product-hire/#products" aria-current={!activeCategory ? 'page' : undefined} className={cn('flex items-center justify-between gap-3 rounded-full px-4 py-2.5 text-[0.95rem] font-semibold whitespace-nowrap transition lg:rounded-xl', !activeCategory ? 'bg-brand-700 text-white' : 'bg-white text-ink hover:bg-brand-50 lg:bg-transparent')}>All products</Link>
              </li>
              {categories.map((c) => (
                <li key={c.slug} className="shrink-0">
                  <Link href={c.href} aria-current={activeCategory === c.slug ? 'page' : undefined}
                    className={cn('flex items-center justify-between gap-3 rounded-full px-4 py-2.5 text-[0.95rem] font-semibold whitespace-nowrap transition lg:rounded-xl', activeCategory === c.slug ? 'bg-brand-700 text-white' : 'bg-white text-ink hover:bg-brand-50 lg:bg-transparent')}>
                    {c.name} <span className={cn('text-xs', activeCategory === c.slug ? 'text-white/70' : 'text-muted')}>{c.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <div className="min-w-0 lg:col-span-9">
          <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="catalogue-title" className="text-h3">{title}</h2>
              <p className="mt-1 text-sm text-muted" aria-live="polite">{meta.total} {meta.total === 1 ? 'item' : 'items'}{params.q ? ` matching “${params.q}”` : ''}{filtered ? ' (filtered)' : ''}</p>
            </div>
            <Form method="get" action={basePath} className="flex flex-wrap gap-2" role="search" onChange={(e) => ['sort', 'mode', 'availability'].includes(e.target.name) && submit(e.currentTarget, { preventScrollReset: true })}>
              {params.mode && <input type="hidden" name="mode" value={params.mode} />}
              {params.availability && <input type="hidden" name="availability" value={params.availability} />}
              {params.minPrice != null && <input type="hidden" name="min" value={params.minPrice} />}
              {params.maxPrice != null && <input type="hidden" name="max" value={params.maxPrice} />}
              <div className="relative min-w-0 flex-1 sm:flex-none">
                <label htmlFor="cat-q" className="sr-only">Search products</label>
                <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
                <input id="cat-q" type="search" name="q" defaultValue={params.q || ''} placeholder="Search products" className="field-input h-12 w-full py-2 pl-11 sm:w-56" />
              </div>
              <label htmlFor="cat-sort" className="sr-only">Sort products</label>
              <select id="cat-sort" name="sort" defaultValue={params.sort || 'featured'} className="field-input h-12 w-auto py-2">
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <noscript><button type="submit" className="btn btn-secondary btn-sm">Apply</button></noscript>
            </Form>
          </div>
          <Form method="get" action={basePath} className="mb-8 flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-card" aria-label="Filter products" onChange={(e) => e.target.tagName === 'SELECT' && submit(e.currentTarget, { preventScrollReset: true })}>
            {params.q && <input type="hidden" name="q" value={params.q} />}
            {params.sort && params.sort !== 'featured' && <input type="hidden" name="sort" value={params.sort} />}
            <label className="text-sm font-semibold text-ink">How to order
              <select name="mode" defaultValue={params.mode || ''} className="field-input mt-1 h-11 py-1.5">
                <option value="">All products</option>
                <option value="order">Order online{count(facets?.mode, 'order') != null ? ` (${count(facets.mode, 'order')})` : ''}</option>
                <option value="quote">Price on request{count(facets?.mode, 'quote') != null ? ` (${count(facets.mode, 'quote')})` : ''}</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-ink">Availability
              <select name="availability" defaultValue={params.availability || ''} className="field-input mt-1 h-11 py-1.5">
                <option value="">Any</option>
                {(facets?.availability || []).filter((a) => a.value !== 'unavailable').map((a) => <option key={a.value} value={a.value}>{{ available: 'Available', limited: 'Limited stock', on_request: 'On request' }[a.value]} ({a.count})</option>)}
              </select>
            </label>
            <fieldset className="flex items-end gap-2">
              <legend className="text-sm font-semibold text-ink">Price ex VAT (€)</legend>
              <label className="sr-only" htmlFor="cat-min">Minimum price</label>
              <input id="cat-min" name="min" type="number" min="0" step="1" inputMode="numeric" defaultValue={params.minPrice ?? ''} placeholder={facets ? String(Math.floor(facets.price.minCents / 100)) : 'Min'} className="field-input mt-1 h-11 w-24 py-1.5" />
              <span className="pb-3 text-muted">–</span>
              <label className="sr-only" htmlFor="cat-max">Maximum price</label>
              <input id="cat-max" name="max" type="number" min="0" step="1" inputMode="numeric" defaultValue={params.maxPrice ?? ''} placeholder={facets ? String(Math.ceil(facets.price.maxCents / 100)) : 'Max'} className="field-input mt-1 h-11 w-24 py-1.5" />
            </fieldset>
            <button type="submit" className="btn btn-secondary btn-sm h-11">Apply</button>
            {filtered && <Link href={`${basePath}${params.q ? `?q=${encodeURIComponent(params.q)}` : ''}`} className="text-sm font-semibold text-brand-700 hover:underline">Clear filters</Link>}
          </Form>
          {items.length ? (
            <ul className={cn('grid grid-cols-2 gap-4 transition-opacity sm:gap-5 xl:grid-cols-3', loading && 'opacity-50')} aria-busy={loading}>
              {items.map((p) => <li key={p.id}><ProductCard p={p} /></li>)}
            </ul>
          ) : (
            <EmptyState title="No products found" text="Try a different search, browse another category, or contact us — we stock far more than we list online." cta={{ label: 'Contact us', href: '/contact-us/' }} />
          )}
          <Pagination page={meta.page} pages={meta.pages} basePath={basePath} params={keep} />
        </div>
      </div>
    </section>
  );
}
