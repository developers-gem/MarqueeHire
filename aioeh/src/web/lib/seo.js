// @ts-check
import { mediaUrl } from './media.js';

/** Root loader data (site settings + absolute site URL) from route `matches`. */
export const rootData = (matches) => { const m = matches?.find((x) => x?.id === 'root'); return m?.loaderData ?? m?.data ?? {}; };

const TITLE_MAX = 65;
const DESC_MAX = 160;
/** Shortens text to `max` characters at a word boundary (search engines cut longer snippets mid-word). */
export function clip(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[\s,;:—–-]+$/, '')}…`;
}

/** Absolute canonical for an override: absolute URLs kept, /paths prefixed with the site URL. */
const absolute = (u, siteUrl) => (/^https?:\/\//.test(u) ? u : `${siteUrl}${u.startsWith('/') ? '' : '/'}${u}`);

/**
 * Builds the React Router `meta` array for a page: unique title, description, canonical,
 * robots, Open Graph, Twitter card and JSON-LD.
 * `seo` is the item's CMS SEO panel; its overrides (canonical, OG title/description/image, noindex,
 * nofollow, schemaType "none", extra JSON-LD) win over the route's computed values.
 * `page` > 1 makes the title and canonical page-specific (self-referencing pagination, as Google recommends).
 * @param {{matches: any[], title?: string, description?: string, path: string, image?: any, type?: string, noindex?: boolean, jsonLd?: any[], rawTitle?: boolean, seo?: any, page?: number}} o
 */
export function buildMeta({ matches, title, description, path, image, type = 'website', noindex = false, jsonLd = [], rawTitle = false, seo = {}, page = 1 }) {
  const { siteUrl = '', bootstrap } = rootData(matches);
  const defaults = bootstrap?.seoDefaults || {};
  const siteName = bootstrap?.site?.name || 'All in One Event Hire';
  seo = seo || {};
  const baseTitle = seo.title || title;
  const pagedTitle = baseTitle && page > 1 ? `${baseTitle} — Page ${page}` : baseTitle;
  // The brand suffix ("| All in One Event Hire") is only added when the whole title still fits in search results (≤ 65 chars);
  // Google shows the site name separately, so a long, descriptive page title is worth more than the suffix.
  const templated = pagedTitle && (defaults.titleTemplate || '%s').replace('%s', pagedTitle);
  const fullTitle = !pagedTitle ? defaults.defaultTitle : rawTitle || pagedTitle.includes(siteName) || templated.length > TITLE_MAX ? pagedTitle : templated;
  const desc = clip(seo.description || description || defaults.defaultDescription, DESC_MAX);
  const pagedPath = page > 1 ? `${path}${path.includes('?') ? '&' : '?'}page=${page}` : path;
  const canonical = seo.canonical ? absolute(seo.canonical, siteUrl) : `${siteUrl}${pagedPath}`;
  const img = (seo.ogImage?.src && seo.ogImage) || image || defaults.defaultOgImage || bootstrap?.site?.defaultOgImage;
  const imgUrl = img?.src ? (/^https?:/.test(img.src) ? mediaUrl(img, 1200) : `${siteUrl}${mediaUrl(img, 1200)}`) : undefined;
  const ogTitle = seo.ogTitle || fullTitle;
  const ogDesc = clip(seo.ogDescription || seo.description || description || defaults.defaultDescription, 200);
  const robots = [noindex || seo.noindex ? 'noindex' : 'index', seo.nofollow ? 'nofollow' : 'follow'];
  if (robots[0] === 'index') robots.push('max-image-preview:large');
  const tags = [
    { title: fullTitle },
    { name: 'description', content: desc },
    { tagName: 'link', rel: 'canonical', href: canonical },
    { name: 'robots', content: robots.join(', ') },
    { property: 'og:site_name', content: siteName },
    { property: 'og:locale', content: 'en_IE' },
    { property: 'og:type', content: type },
    { property: 'og:title', content: ogTitle },
    { property: 'og:description', content: ogDesc },
    { property: 'og:url', content: canonical },
    { name: 'twitter:card', content: imgUrl ? 'summary_large_image' : 'summary' },
    { name: 'twitter:title', content: ogTitle },
    { name: 'twitter:description', content: ogDesc },
  ];
  if (defaults.twitterHandle) tags.push({ name: 'twitter:site', content: `@${String(defaults.twitterHandle).replace(/^@/, '')}` });
  if (imgUrl) {
    tags.push({ property: 'og:image', content: imgUrl }, { property: 'og:image:alt', content: img.alt || siteName }, { name: 'twitter:image', content: imgUrl }, { name: 'twitter:image:alt', content: img.alt || siteName });
  }
  // schemaType "none" turns off the page's own structured data; breadcrumbs stay (they describe the site, not the page)
  const ld = seo.schemaType === 'none' ? jsonLd.filter((x) => x?.['@type'] === 'BreadcrumbList') : jsonLd;
  if (seo.schemaType && !['auto', 'none'].includes(seo.schemaType)) {
    const main = ld.find((x) => x && x['@type'] !== 'BreadcrumbList');
    if (main && !['LocalBusiness', 'WebSite'].includes(main['@type'])) main['@type'] = seo.schemaType;
    else if (!main) ld.push({ '@context': 'https://schema.org', '@type': seo.schemaType, name: baseTitle, url: canonical, description: desc });
  }
  for (const x of ld.filter(Boolean)) tags.push({ 'script:ld+json': x });
  if (seo.schemaJson) { try { const extra = JSON.parse(seo.schemaJson); if (extra && typeof extra === 'object') tags.push({ 'script:ld+json': { '@context': 'https://schema.org', ...extra } }); } catch { /* validated on save */ } }
  return tags;
}

/** Organization (publisher identity) — complements LocalBusiness on the homepage. */
export function organizationLd(site, siteUrl, org = {}) {
  if (!site) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${siteUrl}/#organization`,
    name: org.name || site.name,
    url: `${siteUrl}/`,
    logo: site.logo?.src ? `${siteUrl}${site.logo.src}` : undefined,
    email: site.email,
    telephone: site.phone?.international,
    sameAs: (site.social || []).map((s) => s.url),
  };
}

/** @param {{label: string, href: string}[]} crumbs @param {string} siteUrl */
export const breadcrumbLd = (crumbs, siteUrl) =>
  crumbs?.length > 1 && {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, item: `${siteUrl}${c.href}` })),
  };

/** LocalBusiness + Organization (homepage, contact). Reviews deliberately not marked up (docs/plan/04 §I.3). */
export function localBusinessLd(site, siteUrl) {
  if (!site) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${siteUrl}/#business`,
    name: site.name,
    description: site.description,
    url: `${siteUrl}/`,
    logo: `${siteUrl}${site.logo?.src}`,
    image: site.defaultOgImage ? `${siteUrl}${mediaUrl(site.defaultOgImage, 1200)}` : undefined,
    telephone: site.phone?.international,
    email: site.email,
    foundingDate: String(site.foundedYear || ''),
    address: { '@type': 'PostalAddress', streetAddress: site.address?.lines?.slice(0, 2).join(', '), addressLocality: site.address?.locality, addressRegion: site.address?.region, addressCountry: site.address?.country },
    geo: site.address?.geo && { '@type': 'GeoCoordinates', latitude: site.address.geo.lat, longitude: site.address.geo.lng },
    areaServed: { '@type': 'Country', name: 'Ireland' },
    sameAs: (site.social || []).map((s) => s.url),
  };
}

export const faqLd = (items) =>
  items?.length && {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer.replace(/<[^>]+>/g, '') } })),
  };
