import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { catalogueApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import { mediaUrl } from '@/web/lib/media.js';
import View from '@/web/views/ProductView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const product = await orNotFound(catalogueApi.product(params.slug, preview));
  const cat = product.categories.find((c) => c.slug !== 'product-hire') || product.categories[0];
  const breadcrumbs = [{ label: 'Home', href: '/' }, { label: 'Product Hire', href: '/product-hire/' }, ...(cat ? [{ label: cat.name, href: cat.href }] : []), { label: product.name, href: product.href }];
  return { product, breadcrumbs, preview: Boolean(preview) };
}

function meta(root, d) {
  const { siteUrl } = root;
  const p = d.product;
  const desc = p.seo?.description || `Hire ${p.name}${p.mode !== 'order' ? '' : ` from €${(p.priceExVatCents / 100).toFixed(2)} ex VAT`}. ${p.highlights.slice(0, 2).join('. ')} — collection from Wexford or delivery on request.`.replace(/\s+/g, ' ').trim();
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku || p.id,
    image: p.images.map((i) => `${siteUrl}${mediaUrl(i, 1200)}`), description: desc, category: p.category?.name,
    brand: { '@type': 'Brand', name: 'All in One Event Hire' },
    ...(p.mode !== 'order' ? {} : {
      offers: {
        '@type': 'Offer', url: `${siteUrl}${p.href}`, priceCurrency: 'EUR', price: (p.priceExVatCents / 100).toFixed(2),
        priceSpecification: { '@type': 'UnitPriceSpecification', price: (p.priceExVatCents / 100).toFixed(2), priceCurrency: 'EUR', valueAddedTaxIncluded: false },
        availability: { available: 'https://schema.org/InStock', limited: 'https://schema.org/LimitedAvailability', on_request: 'https://schema.org/PreOrder', unavailable: 'https://schema.org/OutOfStock' }[p.availability] || 'https://schema.org/InStock',
        businessFunction: 'http://purl.org/goodrelations/v1#LeaseOut', seller: { '@id': `${siteUrl}/#business` },
      },
    }),
  };
  return seo(root, { seo: p.seo, title: p.seo?.title || `${p.name} Hire`, description: desc.slice(0, 160), path: p.href, image: p.images[0], type: 'product', noindex: d.preview || p.seo?.noindex, jsonLd: [productLd, breadcrumbLd(d.breadcrumbs, siteUrl)] });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
