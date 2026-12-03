'use client';
import Link from 'next/link';
import { contentApi } from '@/web/lib/api/services.js';
import { PageHeader } from '@/web/blocks/Hero.jsx';




export default function HtmlSitemapView({ data: loaderData }) {
  const { map } = loaderData;
  const groups = [['Pages', map.pages], ['Product hire', map.categories], ['Galleries', map.galleries], ['Careers', map.jobs], ['News', map.posts]];
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Sitemap', href: '/sitemap/' }]} data={{ heading: 'Sitemap', ctas: [] }} />
      <section className="section-tight bg-white">
        <div className="container-x columns-1 gap-12 sm:columns-2 lg:columns-3">
          {groups.map(([title, items]) => (
            <div key={title} className="mb-10 break-inside-avoid">
              <h2 className="text-xl font-bold">{title}</h2>
              <ul className="mt-4 space-y-2">{items.map((i) => <li key={i.href}><Link href={i.href} className="text-body hover:text-brand-700 hover:underline">{i.title}</Link></li>)}</ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
