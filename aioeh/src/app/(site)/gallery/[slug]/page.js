import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { galleriesApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import { mediaUrl } from '@/web/lib/media.js';
import View from '@/web/views/GalleryAlbumView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  return { album: await orNotFound(galleriesApi.get(params.slug)) };
}

function meta(root, d) {
  const { siteUrl } = root;
  const a = d.album;
  return seo(root, {
    seo: a.seo, title: a.seo?.title || `${a.title} — Photo Gallery`, path: a.href, image: a.cover,
    description: a.seo?.description || `${a.count} photos of ${a.title.toLowerCase()} by All in One Event Hire — marquees, interiors, furniture and lighting from real events across Ireland.`,
    jsonLd: [breadcrumbLd(a.breadcrumbs, siteUrl), { '@context': 'https://schema.org', '@type': 'ImageGallery', name: a.title, url: `${siteUrl}${a.href}`, image: a.images.slice(0, 20).map((i) => `${siteUrl}${mediaUrl(i, 1200)}`) }],
  });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
