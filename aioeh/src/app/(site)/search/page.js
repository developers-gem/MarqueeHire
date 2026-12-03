import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { contentApi } from '@/web/lib/api/server.js';
import View from '@/web/views/SearchView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const q = (searchParams.get('q') || '').trim().slice(0, 100);
  return { q, results: q.length >= 2 ? await contentApi.search(q) : { items: [], total: 0 } };
}

function meta(root, d) {
  const { siteUrl } = root;
  return seo(root, { title: d.q ? `Search results for “${d.q}”` : 'Search', path: '/search', noindex: true });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
