'use client';
import { caseStudiesApi } from '@/web/lib/api/services.js';
import { mediaUrl } from '@/web/lib/media.js';
import { PageHeader } from '@/web/blocks/Hero.jsx';
import { RichText } from '@/web/components/ui/RichText.jsx';
import { GalleryGrid } from '@/web/components/ui/Lightbox.jsx';
import { ButtonLink } from '@/web/components/ui/Button.jsx';
import { CaseStudyCard } from '@/web/blocks/MediaBlocks.jsx';
import { PreviewBanner } from '@/web/components/layout/PreviewBanner.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';




export default function CaseStudyView({ data: loaderData }) {
  const { c, preview } = loaderData;
  const facts = [['Event', c.eventType], ['Location', c.location], ['Guests', c.guests], ['Date', c.eventDate]].filter(([, v]) => v);
  return (
    <>
      {preview && <PreviewBanner page={{ title: c.title, status: c.status }} />}
      <PageHeader breadcrumbs={c.breadcrumbs} data={{ eyebrow: 'Case study', heading: c.title, subheading: c.summary, media: c.cover, ctas: [] }} />
      <section className="section bg-white">
        <div className="container-x grid gap-12 lg:grid-cols-12">
          <article className="lg:col-span-8"><RichText html={c.body} className="text-[1.08rem]" /></article>
          <aside className="space-y-6 lg:col-span-4">
            {facts.length > 0 && (
              <dl className="rounded-3xl bg-ivory p-7">
                {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-3 last:border-0"><dt className="text-muted">{k}</dt><dd className="font-semibold text-ink capitalize">{v}</dd></div>)}
              </dl>
            )}
            {c.quote && (
              <figure className="rounded-3xl bg-brand-800 p-7 text-white/85">
                <Icon name="quote" size={30} className="text-gold-300" />
                <blockquote className="mt-3 text-lg">“{c.quote}”</blockquote>
                {c.quoteAuthor && <figcaption className="mt-4 text-sm font-semibold text-white">{c.quoteAuthor}</figcaption>}
              </figure>
            )}
            <ButtonLink href="/receive-an-estimate/" variant="primary" arrow>Plan a similar event</ButtonLink>
          </aside>
        </div>
        {c.gallery.length > 0 && <div className="container-x mt-16"><GalleryGrid images={c.gallery} label={c.title} /></div>}
      </section>
      {c.others.length > 0 && (
        <section className="section bg-ivory" aria-labelledby="more-cases">
          <div className="container-x">
            <h2 id="more-cases" className="text-h2 mb-10">More real events</h2>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{c.others.map((o) => <li key={o.id}><CaseStudyCard c={o} /></li>)}</ul>
          </div>
        </section>
      )}
    </>
  );
}
