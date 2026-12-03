'use client';
import { BlockRenderer } from '@/web/blocks/BlockRenderer.jsx';
import { galleriesApi } from '@/web/lib/api/services.js';
import { AlbumCard } from '@/web/components/content/Cards.jsx';
import { Reveal } from '@/web/components/ui/Reveal.jsx';




export default function GalleryIndexView({ data: loaderData }) {
  const { page, albums } = loaderData;
  return (
    <>
      <BlockRenderer blocks={page.blocks} breadcrumbs={page.breadcrumbs} />
      <section className="section bg-white" aria-label="Galleries">
        <div className="container-x">
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {albums.map((a, i) => <Reveal as="li" key={a.slug} delay={(i % 3) * 80}><AlbumCard a={a} headingLevel="h2" /></Reveal>)}
          </ul>
        </div>
      </section>
    </>
  );
}
