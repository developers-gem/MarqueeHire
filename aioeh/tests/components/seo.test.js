import { describe, expect, test } from 'vitest';
import { buildMeta, breadcrumbLd, faqLd, organizationLd, clip } from '@/web/lib/seo.js';
import { srcSet, mediaUrl } from '@/web/lib/media.js';

const matches = [{ id: 'root', loaderData: { siteUrl: 'https://www.marqueehire.ie', bootstrap: { site: { name: 'All in One Event Hire' }, seoDefaults: { titleTemplate: '%s | All in One Event Hire', defaultDescription: 'Default description' } } } }];

describe('buildMeta', () => {
  test('title template, canonical, robots, OG and JSON-LD', () => {
    const tags = buildMeta({ matches, title: 'Wedding Marquees', description: 'Desc', path: '/marquee-hire/weddings/', image: { src: '/media/a.webp', width: 2400, alt: 'A marquee' }, jsonLd: [{ '@type': 'Thing' }, false] });
    const find = (k, v) => tags.find((t) => t[k] === v);
    expect(tags[0]).toEqual({ title: 'Wedding Marquees | All in One Event Hire' });
    expect(find('rel', 'canonical').href).toBe('https://www.marqueehire.ie/marquee-hire/weddings/');
    expect(find('name', 'robots').content).toMatch(/^index/);
    expect(find('property', 'og:image').content).toBe('https://www.marqueehire.ie/media/a.webp?w=1200');
    expect(tags.filter((t) => t['script:ld+json'])).toHaveLength(1);
  });
  test('noindex and default description; site name not duplicated', () => {
    const tags = buildMeta({ matches, title: 'Basket | All in One Event Hire', path: '/basket/', noindex: true });
    expect(tags[0].title).toBe('Basket | All in One Event Hire');
    expect(tags.find((t) => t.name === 'robots').content).toBe('noindex, follow');
    expect(tags.find((t) => t.name === 'description').content).toBe('Default description');
  });
});

describe('CMS SEO overrides and pagination', () => {
  const find = (tags, k, v) => tags.find((t) => t[k] === v);
  test('canonical, OG overrides, robots directives and extra JSON-LD from the SEO panel win', () => {
    const tags = buildMeta({
      matches, title: 'Computed', description: 'Computed desc', path: '/a/', jsonLd: [{ '@type': 'Article' }],
      seo: { title: 'Admin title', description: 'Admin desc', canonical: '/b/', ogTitle: 'OG t', ogDescription: 'OG d', ogImage: { src: '/media/og.webp', alt: 'OG alt' }, nofollow: true, schemaType: 'NewsArticle', schemaJson: '{"@type":"Event","name":"Open day"}' },
    });
    expect(tags[0].title).toBe('Admin title | All in One Event Hire');
    expect(find(tags, 'name', 'description').content).toBe('Admin desc');
    expect(find(tags, 'rel', 'canonical').href).toBe('https://www.marqueehire.ie/b/');
    expect(find(tags, 'property', 'og:title').content).toBe('OG t');
    expect(find(tags, 'name', 'twitter:description').content).toBe('OG d');
    expect(find(tags, 'property', 'og:image').content).toContain('/media/og.webp');
    expect(find(tags, 'name', 'robots').content).toBe('index, nofollow, max-image-preview:large');
    const ld = tags.filter((t) => t['script:ld+json']).map((t) => t['script:ld+json']['@type']);
    expect(ld).toEqual(['NewsArticle', 'Event']);
  });
  test('noindex from the panel; schemaType none keeps only breadcrumbs', () => {
    const tags = buildMeta({ matches, title: 'X', path: '/x/', seo: { noindex: true, schemaType: 'none' }, jsonLd: [{ '@type': 'Service' }, { '@type': 'BreadcrumbList' }] });
    expect(find(tags, 'name', 'robots').content).toBe('noindex, follow');
    expect(tags.filter((t) => t['script:ld+json']).map((t) => t['script:ld+json']['@type'])).toEqual(['BreadcrumbList']);
  });
  test('paginated listings self-canonicalise with a page-specific title', () => {
    const tags = buildMeta({ matches, title: 'News', path: '/news/', page: 3 });
    expect(tags[0].title).toBe('News — Page 3 | All in One Event Hire');
    expect(find(tags, 'rel', 'canonical').href).toBe('https://www.marqueehire.ie/news/?page=3');
  });
  test('Organization schema', () => {
    const o = organizationLd({ name: 'AIO', logo: { src: '/logo.png' }, social: [{ url: 'https://facebook.com/x' }] }, 'https://x.ie');
    expect(o).toMatchObject({ '@type': 'Organization', '@id': 'https://x.ie/#organization', logo: 'https://x.ie/logo.png', sameAs: ['https://facebook.com/x'] });
  });
});

describe('structured data helpers', () => {
  test('breadcrumbs and FAQ', () => {
    const b = breadcrumbLd([{ label: 'Home', href: '/' }, { label: 'News', href: '/news/' }], 'https://x.ie');
    expect(b.itemListElement[1]).toEqual({ '@type': 'ListItem', position: 2, name: 'News', item: 'https://x.ie/news/' });
    expect(breadcrumbLd([{ label: 'Home', href: '/' }], 'https://x.ie')).toBe(false);
    expect(faqLd([{ question: 'Q?', answer: '<p>A</p>' }]).mainEntity[0].acceptedAnswer.text).toBe('A');
  });
});

describe('responsive images', () => {
  test('srcset never upscales and SVGs are passed through', () => {
    const s = srcSet({ src: '/media/x.webp', width: 1000 });
    expect(s).toContain('/media/x.webp?w=960 960w');
    expect(s).toContain('/media/x.webp?w=1000 1000w');
    expect(s).not.toContain('1280w');
    expect(srcSet({ src: '/media/logo.svg', width: 160 })).toBeUndefined();
    expect(mediaUrl({ src: '/media/x.webp', width: 500 }, 1200)).toBe('/media/x.webp?w=500');
  });
});


import { toMetadata } from '@/web/lib/next-seo.js';
import { catalogueParams, isFilteredView } from '@/web/lib/catalogue-params.js';
describe('Next.js metadata bridge', () => {
  test('buildMeta tags become a Next.js Metadata object', () => {
    const md = toMetadata(buildMeta({ matches, title: 'Glassware', description: 'D', path: '/product-hire/glassware/', image: { src: '/media/g.webp', alt: 'Glasses' }, seo: { nofollow: true } }));
    expect(md.title).toEqual({ absolute: 'Glassware | All in One Event Hire' });
    expect(md.alternates.canonical).toBe('https://www.marqueehire.ie/product-hire/glassware/');
    expect(md.robots).toBe('index, nofollow, max-image-preview:large');
    expect(md.openGraph.images[0]).toEqual({ url: 'https://www.marqueehire.ie/media/g.webp?w=1200', alt: 'Glasses' });
    expect(md.twitter.card).toBe('summary_large_image');
  });
  test('catalogue params: filters make a view noindex; page is clamped', () => {
    const p = catalogueParams(new URLSearchParams('page=-3&sort=price-asc'));
    expect(p.page).toBe(1);
    expect(isFilteredView(p)).toBe(true);
    expect(isFilteredView(catalogueParams(new URLSearchParams('page=2')))).toBe(false);
  });
});
