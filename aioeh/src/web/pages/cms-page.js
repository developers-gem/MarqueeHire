// Any CMS page, resolved by URL path (home, service landings, about, contact, legal, FAQs…). Used by "/" and the catch-all route.
import { getRoot, loadCmsPage, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { breadcrumbLd, localBusinessLd, organizationLd, faqLd } from '@/web/lib/seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import CmsPageView from '@/web/views/CmsPageView.jsx';

async function load(props) {
  const { params, preview } = await readProps(props);
  const path = params.slug ? `/${params.slug.map(decodeURIComponent).join('/')}/` : '/';
  return loadCmsPage(path, preview);
}

function meta(root, d) {
  const { page } = d;
  const { siteUrl, bootstrap } = root;
  const faqs = page.blocks.filter((b) => b.type === 'faq').flatMap((b) => b.data.items);
  const isHome = page.path === '/';
  return seo(root, {
    seo: page.seo, title: page.seo?.title || page.title, description: page.seo?.description, path: page.path, image: page.seo?.ogImage,
    noindex: page.noindex || d.preview, rawTitle: isHome,
    jsonLd: [
      isHome && localBusinessLd(bootstrap?.site, siteUrl),
      isHome && organizationLd(bootstrap?.site, siteUrl, bootstrap?.seoDefaults?.organization),
      isHome && { '@context': 'https://schema.org', '@type': 'WebSite', name: bootstrap?.site?.name, url: `${siteUrl}/`, potentialAction: { '@type': 'SearchAction', target: `${siteUrl}/search?q={query}`, 'query-input': 'required name=query' } },
      page.template === 'landing' && !isHome && { '@context': 'https://schema.org', '@type': 'Service', name: page.title, serviceType: 'Marquee hire', provider: { '@id': `${siteUrl}/#business` }, areaServed: 'Ireland', description: page.seo?.description },
      faqLd(faqs),
      breadcrumbLd(page.breadcrumbs, siteUrl),
    ],
  });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function CmsPage(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><CmsPageView data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
