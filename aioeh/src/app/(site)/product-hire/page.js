import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { catalogueApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import { catalogueParams, isFilteredView } from '@/web/lib/catalogue-params.js';
import View from '@/web/views/ProductHireView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const p = catalogueParams(searchParams);
  const [{ page }, categories, products] = await Promise.all([loadCmsPage('/product-hire/', preview), catalogueApi.categories(), catalogueApi.products(p)]);
  return { page, categories, products, params: p };
}

function meta(root, d) {
  const { siteUrl } = root;
  return seo(root, { seo: d.page.seo, page: d.params.page, title: d.page.seo.title, description: d.page.seo.description, path: '/product-hire/', image: d.page.seo.ogImage, noindex: isFilteredView(d.params), jsonLd: [breadcrumbLd(d.page.breadcrumbs, siteUrl)] });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
