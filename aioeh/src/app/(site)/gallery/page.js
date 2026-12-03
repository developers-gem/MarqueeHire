import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { galleriesApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import View from '@/web/views/GalleryIndexView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const [{ page }, albums] = await Promise.all([loadCmsPage('/gallery/', preview), galleriesApi.list()]);
  return { page, albums };
}

function meta(root, d) {
  const { siteUrl } = root;
  return seo(root, { seo: d.page.seo, title: d.page.seo.title, description: d.page.seo.description, path: '/gallery/', image: d.page.seo.ogImage, jsonLd: [breadcrumbLd(d.page.breadcrumbs, siteUrl)] });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
