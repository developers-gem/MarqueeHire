'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BlockRenderer } from '@/web/blocks/BlockRenderer.jsx';
import { testimonialsApi } from '@/web/lib/api/services.js';
import { TestimonialCard } from '@/web/components/content/Cards.jsx';
import { cn } from '@/web/lib/format.js';

const FILTERS = [['', 'All stories'], ['wedding', 'Weddings'], ['party', 'Parties'], ['corporate', 'Corporate'], ['festival', 'Festivals & events']];




export default function TestimonialsView({ data: loaderData }) {
  const { page, items } = loaderData;
  const sp = useSearchParams();
  const type = sp.get('type') || '';
  const shown = type ? items.filter((t) => t.eventType === type) : items;
  return (
    <>
      <BlockRenderer blocks={page.blocks} breadcrumbs={page.breadcrumbs} />
      <section className="section bg-ivory" aria-label="Customer testimonials">
        <div className="container-x">
          <nav aria-label="Filter testimonials" className="mb-10">
            <ul className="flex flex-wrap gap-2">
              {FILTERS.map(([v, l]) => (
                <li key={v}>
                  <Link href={v ? `/testimonials/?type=${v}` : '/testimonials/'} scroll={false} aria-current={type === v ? 'true' : undefined}
                    className={cn('inline-flex rounded-full px-5 py-2.5 text-sm font-semibold transition', type === v ? 'bg-brand-700 text-white' : 'bg-white text-ink hover:bg-brand-50')}>
                    {l} <span className="ml-1.5 opacity-60">{v ? items.filter((t) => t.eventType === v).length : items.length}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ul className="columns-1 gap-5 md:columns-2 xl:columns-3 [&>li]:mb-5">
            {shown.map((t) => <li key={t.id} className="break-inside-avoid"><TestimonialCard t={t} clamp={false} /></li>)}
          </ul>
        </div>
      </section>
      <BlockRenderer blocks={page.footerBlocks} />
    </>
  );
}
