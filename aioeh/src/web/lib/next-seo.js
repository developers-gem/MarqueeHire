// @ts-check
/**
 * Bridges buildMeta() (one place for titles, descriptions, canonicals, Open Graph, Twitter and JSON-LD rules) to
 * Next.js: tags → the `Metadata` object returned by generateMetadata(), and the JSON-LD list rendered by <JsonLd>.
 */
import { buildMeta } from './seo.js';

/** @param {{ bootstrap: any, siteUrl: string }} root @param {Parameters<typeof buildMeta>[0] extends infer A ? Omit<A, 'matches'> : never} o */
export function seo(root, o) {
  const tags = buildMeta({ ...o, matches: [{ id: 'root', loaderData: root }] });
  return { metadata: toMetadata(tags), jsonLd: tags.filter((t) => t['script:ld+json']).map((t) => t['script:ld+json']) };
}

/** @param {any[]} tags @returns {import('next').Metadata} */
export function toMetadata(tags) {
  const by = (k, v) => tags.find((t) => t[k] === v);
  const val = (k, v) => by(k, v)?.content;
  const image = val('property', 'og:image');
  /** @type {any} */
  const md = {
    title: { absolute: tags.find((t) => 'title' in t)?.title },
    description: val('name', 'description'),
    alternates: { canonical: by('rel', 'canonical')?.href },
    robots: val('name', 'robots'),
    openGraph: {
      siteName: val('property', 'og:site_name'), locale: val('property', 'og:locale'), type: val('property', 'og:type') === 'product' ? 'website' : val('property', 'og:type'),
      title: val('property', 'og:title'), description: val('property', 'og:description'), url: val('property', 'og:url'),
      ...(image ? { images: [{ url: image, alt: val('property', 'og:image:alt') }] } : {}),
    },
    twitter: {
      card: val('name', 'twitter:card'), title: val('name', 'twitter:title'), description: val('name', 'twitter:description'),
      ...(val('name', 'twitter:site') ? { site: val('name', 'twitter:site') } : {}),
      ...(val('name', 'twitter:image') ? { images: [{ url: val('name', 'twitter:image'), alt: val('name', 'twitter:image:alt') }] } : {}),
    },
  };
  // og:type "product" is not in Next's typed list; emit it as a raw meta tag
  if (val('property', 'og:type') === 'product') md.other = { 'og:type': 'product' };
  return md;
}
