'use client';
import { BlockRenderer } from '@/web/blocks/BlockRenderer.jsx';
import { PreviewBanner } from '@/web/components/layout/PreviewBanner.jsx';


/** Any CMS page, resolved by URL path (home, service landings, about, contact, legal, FAQs…). */




export default function CmsPageView({ data: loaderData }) {
  const { page, preview } = loaderData;
  return (
    <>
      {preview && <PreviewBanner page={page} />}
      <BlockRenderer blocks={page.blocks} breadcrumbs={page.breadcrumbs} />
      <BlockRenderer blocks={page.footerBlocks} />
    </>
  );
}
