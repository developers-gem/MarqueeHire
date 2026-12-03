import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { postsApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import { mediaUrl } from '@/web/lib/media.js';
import View from '@/web/views/NewsArticleView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  return { post: await orNotFound(postsApi.get(params.slug, preview)), preview: Boolean(preview) };
}

function meta(root, d) {
  const { siteUrl } = root;
  const p = d.post;
  return seo(root, {
    seo: p.seo, title: p.seo?.title || p.title, description: p.seo?.description || p.excerpt, path: p.href, image: p.image, type: 'article', noindex: d.preview || p.seo?.noindex,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'Article', headline: p.title, datePublished: p.publishedAt, dateModified: p.updatedAt || p.publishedAt, image: p.image ? [`${siteUrl}${mediaUrl(p.image, 1200)}`] : undefined, author: { '@type': 'Organization', name: root.bootstrap?.site?.name }, publisher: { '@id': `${siteUrl}/#business` }, mainEntityOfPage: `${siteUrl}${p.href}` },
      breadcrumbLd(p.breadcrumbs, siteUrl),
    ],
  });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
