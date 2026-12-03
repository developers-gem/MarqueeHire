'use client';
import { cn } from '../../lib/format.js';
/** Renders CMS rich text. HTML is sanitised server-side by the API (allowlist) before it reaches here. */
export function RichText({ html, className }) {
  if (!html) return null;
  return <div className={cn('prose-aio', className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
