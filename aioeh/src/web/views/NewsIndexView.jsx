'use client';
import { BlockRenderer } from '@/web/blocks/BlockRenderer.jsx';
import { postsApi } from '@/web/lib/api/services.js';
import { PostCard } from '@/web/components/content/Cards.jsx';
import { Pagination } from '@/web/components/ui/Pagination.jsx';
import { Reveal } from '@/web/components/ui/Reveal.jsx';




export default function NewsIndexView({ data: loaderData }) {
  const { page, posts } = loaderData;
  return (
    <>
      <BlockRenderer blocks={page.blocks} breadcrumbs={page.breadcrumbs} />
      <section className="section bg-white" aria-label="Articles">
        <div className="container-x">
          <ul className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
            {posts.items.map((p, i) => <Reveal as="li" key={p.id} delay={(i % 3) * 70}><PostCard p={p} headingLevel="h2" /></Reveal>)}
          </ul>
          <Pagination page={posts.meta.page} pages={posts.meta.pages} basePath="/news/" />
        </div>
      </section>
    </>
  );
}
