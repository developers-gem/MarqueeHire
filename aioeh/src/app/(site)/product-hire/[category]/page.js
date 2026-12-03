import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { catalogueApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import { catalogueParams, isFilteredView } from '@/web/lib/catalogue-params.js';
import View from '@/web/views/ProductCategoryView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const p = catalogueParams(searchParams, { category: params.category });
  const [category, categories, products] = await Promise.all([orNotFound(catalogueApi.category(params.category)), catalogueApi.categories(), orNotFound(catalogueApi.products(p))]);
  const breadcrumbs = [{ label: 'Home', href: '/' }, { label: 'Product Hire', href: '/product-hire/' }, { label: category.name, href: category.href }];
  return { category, categories, products, params: p, breadcrumbs };
}

function meta(root, d) {
  const { siteUrl } = root;
  const c = d.category;
  const title = c.seo?.title || (c.isPackages ? 'Party Packages — Order Tableware Online' : `${c.name} Hire for Weddings, Parties & Events`);
  const description = c.seo?.description || (c.isPackages
    ? 'Order complete home party tableware packages online for collection from Wexford — plates, cutlery, glassware and linen for 10 or 20 guests.'
    : `Hire ${c.name.toLowerCase()} for weddings, parties and events — ${c.count} items, prepared, polished and ready to use. Collection from Wexford or delivery on request.`);
  return seo(root, { seo: c.seo, page: d.params.page, title, description, path: c.href, image: c.image, noindex: isFilteredView(d.params), jsonLd: [breadcrumbLd(d.breadcrumbs, siteUrl), { '@context': 'https://schema.org', '@type': 'CollectionPage', name: c.name, url: `${siteUrl}${c.href}` }] });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
