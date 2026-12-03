import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { postsApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import View from '@/web/views/NewsIndexView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const n = Number(searchParams.get('page')) || 1;
  const [cms, posts] = await Promise.all([loadCmsPage('/news/', preview), postsApi.list({ page: n, limit: 12 })]);
  return { ...cms, posts };
}

function meta(root, d) {
  const { siteUrl } = root;
  return seo(root, { seo: { ...d.page.seo, title: undefined }, page: d.posts.meta.page, title: d.page.seo.title, description: d.page.seo.description, path: '/news/', jsonLd: [breadcrumbLd(d.page.breadcrumbs, siteUrl)] });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
