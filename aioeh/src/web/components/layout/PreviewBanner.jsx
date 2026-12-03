'use client';
import { Icon } from '../ui/Icon.jsx';

/** Shown on draft previews opened from the CMS (noindex, not cached). */
export function PreviewBanner({ page }) {
  return (
    <div role="status" className="sticky top-[var(--header-h)] z-40 bg-amber-300 text-night shadow-card">
      <div className="container-x flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
        <p className="flex items-center gap-2 font-semibold"><Icon name="info" size={18} /> Preview — you are viewing the unpublished draft of “{page.title}”. Visitors still see the published version.</p>
        {page.status && <span className="rounded-full bg-night/10 px-3 py-1 text-xs font-bold tracking-wide uppercase">{page.status}</span>}
      </div>
    </div>
  );
}
