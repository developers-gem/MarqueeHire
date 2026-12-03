'use client';
import { catalogueApi } from '@/web/lib/api/services.js';
import { PageHeader } from '@/web/blocks/Hero.jsx';
import { CatalogueBrowser } from '@/web/components/catalogue/CatalogueBrowser.jsx';
import { useSite } from '@/web/hooks/site.js';
import { Icon } from '@/web/components/ui/Icon.jsx';






export default function ProductCategoryView({ data: loaderData }) {
  const { category, categories, products, params, breadcrumbs } = loaderData;
  const commerce = useSite()?.commerce;
  return (
    <>
      <PageHeader
        breadcrumbs={breadcrumbs}
        data={{
          eyebrow: category.isPackages ? 'Order online' : 'Product hire',
          heading: category.isPackages ? 'Party packages' : `${category.name} hire`,
          subheading: category.isPackages ? 'Complete tableware for your guests. Choose your hire date, place your order and the office will confirm availability.' : 'All our hire products come prepared, polished and packaged correctly — ready to use.',
          ctas: [],
        }}
      />
      {category.isPackages && commerce && (
        <div className="border-b border-line bg-white">
          <ul className="container-x grid gap-4 py-6 text-sm sm:grid-cols-3">
            <li className="flex gap-3"><Icon name="calendar" className="text-gold-500" /> {commerce.leadTimeHours} hours’ notice · {commerce.rentalPeriodHours}-hour hire period</li>
            <li className="flex gap-3"><Icon name="pin" className="text-gold-500" /> Collection from Clonard, Wexford — delivery on request</li>
            <li className="flex gap-3"><Icon name="check" className="text-gold-500" /> Subject to availability — we confirm every order</li>
          </ul>
        </div>
      )}
      <CatalogueBrowser title={category.name} basePath={category.href} products={products} params={params} categories={categories} activeCategory={category.slug} />
    </>
  );
}
