import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { caseStudiesApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import { mediaUrl } from '@/web/lib/media.js';
import View from '@/web/views/CaseStudyView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const c = await orNotFound(caseStudiesApi.get(params.slug, preview));
  return { c, preview: Boolean(preview) };
}

function meta(root, d) {
  const { siteUrl } = root;
  const { c } = d;
  return seo(root, {
    seo: c.seo, title: c.seo?.title || `${c.title} — Case Study`, description: c.seo?.description || c.summary, path: c.href, image: c.seo?.ogImage || c.cover, type: 'article', noindex: d.preview || c.seo?.noindex,
    jsonLd: [breadcrumbLd(c.breadcrumbs, siteUrl), { '@context': 'https://schema.org', '@type': 'Article', headline: c.title, description: c.summary, image: c.cover ? [`${siteUrl}${mediaUrl(c.cover, 1200)}`] : undefined, publisher: { '@id': `${siteUrl}/#business` } }],
  });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
