'use client';
import { Hero, PageHeader } from './Hero.jsx';
import { TrustBar, Intro, MediaText, ServiceGrid, PhotoMosaic, Features, Stats, Process, Checklist, PillList, ComparisonTable, RichTextBlock, ImageGrid, ContactDetails } from './ContentBlocks.jsx';
import { CategoryShowcase, ProductShowcase, Testimonials, GalleryShowcase, LatestPosts, CtaBanner, Faq, FormBlock, JobList } from './CollectionBlocks.jsx';
import { FullWidthImage, Video, Team, CaseStudies, CustomHtml } from './MediaBlocks.jsx';
import { SectionSettings } from '../components/ui/Section.jsx';
import { cn } from '../lib/format.js';

/**
 * Section registry: CMS `type` → component (contract: packages/shared/src/blocks.js).
 * Each section receives its own settings context (background, spacing, alignment, width, anchor);
 * visibility per device is applied here. Unknown types render nothing.
 */
const REGISTRY = {
  trustBar: TrustBar, intro: Intro, mediaText: MediaText, serviceGrid: ServiceGrid, photoMosaic: PhotoMosaic, features: Features,
  stats: Stats, process: Process, checklist: Checklist, pillList: PillList, comparisonTable: ComparisonTable, richText: RichTextBlock,
  imageGrid: ImageGrid, contactDetails: ContactDetails, categoryShowcase: CategoryShowcase, productShowcase: ProductShowcase,
  testimonials: Testimonials, galleryShowcase: GalleryShowcase, latestPosts: LatestPosts, ctaBanner: CtaBanner, faq: Faq, form: FormBlock, jobList: JobList,
  fullWidthImage: FullWidthImage, video: Video, team: Team, caseStudies: CaseStudies, customHtml: CustomHtml,
};

export function BlockRenderer({ blocks = [], breadcrumbs }) {
  return blocks.map((block, i) => {
    let el;
    if (block.type === 'hero') el = <Hero data={block.data} headingLevel={i === 0 ? 'h1' : 'h2'} />;
    else if (block.type === 'pageHeader') el = <PageHeader data={block.data} headingLevel={i === 0 ? 'h1' : 'h2'} breadcrumbs={i === 0 ? breadcrumbs : undefined} />;
    else {
      const C = REGISTRY[block.type];
      if (!C) {
        if (import.meta.env.DEV) console.warn(`Unknown section type "${block.type}"`);
        return null;
      }
      el = <C block={block} />;
    }
    const s = block.settings || {};
    const hide = cn(s.hideOnMobile && 'max-md:hidden', s.hideOnDesktop && 'md:hidden');
    const anchorOnWrapper = s.anchor && ['hero', 'pageHeader', 'trustBar', 'ctaBanner', 'fullWidthImage'].includes(block.type);
    // Below-the-fold sections skip style/layout/paint until they near the viewport (Core Web Vitals: TBT/INP on mobile).
    // Content stays in the DOM and accessibility tree (search engines and find-in-page still see it).
    const offscreen = i >= 2 && !['form'].includes(block.type);
    const wrap = hide || anchorOnWrapper || offscreen;
    return (
      <SectionSettings.Provider key={block.id} value={s}>
        {wrap ? <div className={cn(hide, offscreen && 'cv-auto')} id={anchorOnWrapper ? s.anchor : undefined} data-section={block.type}>{el}</div> : el}
      </SectionSettings.Provider>
    );
  });
}

/** Whether a page starts with a full-bleed image (header renders transparent over it). */
export { startsWithImage } from '@/web/lib/page-chrome.js';
