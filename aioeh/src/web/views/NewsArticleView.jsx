'use client';
import Link from 'next/link';
import { postsApi } from '@/web/lib/api/services.js';
import { PreviewBanner } from '@/web/components/layout/PreviewBanner.jsx';
import { mediaUrl } from '@/web/lib/media.js';
import { formatDate } from '@/web/lib/format.js';
import { Breadcrumbs } from '@/web/components/ui/Breadcrumbs.jsx';
import { Img } from '@/web/components/ui/Img.jsx';
import { RichText } from '@/web/components/ui/RichText.jsx';
import { GalleryGrid } from '@/web/components/ui/Lightbox.jsx';
import { PostCard } from '@/web/components/content/Cards.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';
import { ButtonLink } from '@/web/components/ui/Button.jsx';




export default function NewsArticleView({ data: loaderData }) {
  const { post: p, preview } = loaderData;
  return (
    <>
      {preview && <PreviewBanner page={{ title: p.title, status: p.status }} />}
      <article>
        <header className="bg-ivory">
          <div className="container-narrow pt-10 pb-12 lg:pt-14">
            <Breadcrumbs items={p.breadcrumbs} className="mb-8" />
            <p className="eyebrow">News · <time dateTime={p.publishedAt}>{formatDate(p.publishedAt)}</time></p>
            <h1 className="text-h1 mt-4">{p.title}</h1>
          </div>
        </header>
        {p.image && (
          <div className="container-x -mb-2 max-w-[1100px] pt-2">
            <Img media={p.image} priority sizes="(min-width:1100px) 1100px, 100vw" className="aspect-[16/9]" rounded="rounded-3xl" />
          </div>
        )}
        <div className="container-narrow py-14 lg:py-16">
          <RichText html={p.html} className="text-[1.1rem]" />
          {p.gallery.length > 0 && <div className="mt-12"><GalleryGrid images={p.gallery} label={p.title} /></div>}
          <div className="mt-14 rounded-3xl bg-brand-800 p-8 text-white/85 sm:p-10">
            <p className="text-2xl font-bold text-white">Planning an event?</p>
            <p className="mt-2">Tell us about your plans — we respond to every enquiry within 2 working days.</p>
            <ButtonLink href="/receive-an-estimate/" variant="gold" arrow className="mt-6">Receive an estimate</ButtonLink>
          </div>
          <nav aria-label="More articles" className="mt-12 grid gap-4 border-t border-line pt-8 sm:grid-cols-2">
            {p.older ? <Link href={p.older.href} rel="prev" className="group"><span className="flex items-center gap-1 text-sm text-muted"><Icon name="chevron-left" size={16} /> Older</span><span className="mt-1 block font-semibold text-ink group-hover:text-brand-700">{p.older.title}</span></Link> : <span />}
            {p.newer && <Link href={p.newer.href} rel="next" className="group sm:text-right"><span className="flex items-center gap-1 text-sm text-muted sm:justify-end">Newer <Icon name="chevron-right" size={16} /></span><span className="mt-1 block font-semibold text-ink group-hover:text-brand-700">{p.newer.title}</span></Link>}
          </nav>
        </div>
      </article>
      <section className="section bg-ivory" aria-labelledby="latest-news">
        <div className="container-x">
          <h2 id="latest-news" className="text-h2 mb-10">Latest news</h2>
          <ul className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">{p.related.map((r) => <li key={r.id}><PostCard p={r} /></li>)}</ul>
        </div>
      </section>
    </>
  );
}
