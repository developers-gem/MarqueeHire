import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { contentApi } from '@/web/lib/api/server.js';
import View from '@/web/views/HtmlSitemapView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  return { map: await contentApi.sitemap() };
}

function meta(root, d) {
  const { siteUrl } = root;
  return seo(root, { title: 'Sitemap', description: 'All pages, product categories, galleries and articles on the All in One Event Hire website.', path: '/sitemap/' });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
