'use client';
import { galleriesApi } from '@/web/lib/api/services.js';
import { mediaUrl } from '@/web/lib/media.js';
import { PageHeader } from '@/web/blocks/Hero.jsx';
import { GalleryGrid } from '@/web/components/ui/Lightbox.jsx';
import { AlbumCard } from '@/web/components/content/Cards.jsx';
import { ButtonLink } from '@/web/components/ui/Button.jsx';




export default function GalleryAlbumView({ data: loaderData }) {
  const { album } = loaderData;
  return (
    <>
      <PageHeader breadcrumbs={album.breadcrumbs} data={{ eyebrow: 'Gallery', heading: album.title, subheading: `${album.count} photographs from events we’ve designed, built and looked after.`, media: album.cover, ctas: [] }} />
      <section className="section bg-white" aria-label={`${album.title} photos`}>
        <div className="container-x"><GalleryGrid images={album.images} layout="masonry" label={album.title} /></div>
      </section>
      <section className="section bg-ivory" aria-labelledby="more-galleries">
        <div className="container-x">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <h2 id="more-galleries" className="text-h2">More galleries</h2>
            <ButtonLink href="/receive-an-estimate/" variant="primary" arrow>Plan your event</ButtonLink>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{album.others.slice(0, 3).map((a) => <li key={a.slug}><AlbumCard a={a} /></li>)}</ul>
        </div>
      </section>
    </>
  );
}
