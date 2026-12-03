'use client';
import Link from 'next/link';
import { Icon } from '../ui/Icon.jsx';

/** Phone-first conversion bar on small screens (Fews pattern: "pick up the phone"). */
export function StickyMobileCta({ site, cta }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-px border-t border-line bg-line shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.25)] md:hidden">
      <a href={site.phone.href} className="flex min-h-14 items-center justify-center gap-2 bg-white font-semibold text-ink"><Icon name="phone" size={18} /> Call us</a>
      <Link href={cta.href} className="flex min-h-14 items-center justify-center gap-2 bg-brand-700 font-semibold text-white"><Icon name="calendar" size={18} /> Get an estimate</Link>
    </div>
  );
}
