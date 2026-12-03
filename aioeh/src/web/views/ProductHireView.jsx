'use client';
import { BlockRenderer } from '@/web/blocks/BlockRenderer.jsx';
import { catalogueApi } from '@/web/lib/api/services.js';
import { CategoryCard } from '@/web/components/catalogue/Cards.jsx';
import { Reveal } from '@/web/components/ui/Reveal.jsx';
import { SectionHeading } from '@/web/components/ui/Section.jsx';
import { CatalogueBrowser } from '@/web/components/catalogue/CatalogueBrowser.jsx';






export default function ProductHireView({ data: loaderData }) {
  const { page, categories, products, params } = loaderData;
  return (
    <>
      <BlockRenderer blocks={page.blocks} breadcrumbs={page.breadcrumbs} />
      <section className="section surface-white" aria-labelledby="cat-title">
        <div className="container-x">
          <SectionHeading id="cat-title" eyebrow="Browse by category" heading="What would you like to hire?" />
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
            {categories.map((c, i) => <Reveal as="li" key={c.slug} delay={(i % 4) * 60}><CategoryCard c={c} /></Reveal>)}
          </ul>
        </div>
      </section>
      <CatalogueBrowser title="All products" basePath="/product-hire/" products={products} params={params} categories={categories} />
    </>
  );
}
