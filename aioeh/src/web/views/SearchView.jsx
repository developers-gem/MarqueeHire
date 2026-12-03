'use client';
import Link from 'next/link';
import { Form } from '@/web/lib/router.jsx';
import { contentApi } from '@/web/lib/api/services.js';
import { Img } from '@/web/components/ui/Img.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';
import { EmptyState } from '@/web/components/ui/States.jsx';




export default function SearchView({ data: loaderData }) {
  const { q, results } = loaderData;
  return (
    <>
      <header className="bg-ivory">
        <div className="container-x py-12 lg:py-16">
          <h1 className="text-h1">Search</h1>
          <Form method="get" className="mt-8 flex max-w-2xl gap-2" role="search">
            <label htmlFor="q" className="sr-only">Search the site</label>
            <input id="q" name="q" type="search" defaultValue={q} minLength={2} required placeholder="Marquees, chairs, wedding packages…" className="field-input h-14 text-lg" />
            <button type="submit" className="btn btn-primary h-14 px-7"><Icon name="search" size={18} /> Search</button>
          </Form>
        </div>
      </header>
      <section className="section-tight bg-white">
        <div className="container-x max-w-4xl">
          {q && <p className="mb-6 text-muted" aria-live="polite">{results.total} {results.total === 1 ? 'result' : 'results'} for “{q}”</p>}
          {q && !results.items.length && <EmptyState title="No results found" text="Try another word, or browse our marquee and product hire pages." cta={{ label: 'Contact us', href: '/contact-us/' }} />}
          <ul className="divide-y divide-line">
            {results.items.map((r) => (
              <li key={r.href} className="group relative flex gap-5 py-6">
                <div className="w-24 shrink-0 overflow-hidden rounded-xl bg-ivory sm:w-32"><Img media={r.image} sizes="128px" className="aspect-[4/3]" /></div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[0.14em] text-brand-600 uppercase">{r.type}</p>
                  <h2 className="mt-1 text-lg font-bold text-ink group-hover:text-brand-700"><Link href={r.href} className="after:absolute after:inset-0">{r.title}</Link></h2>
                  {r.excerpt && <p className="mt-1 line-clamp-2 text-[0.95rem] text-muted">{r.excerpt}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
