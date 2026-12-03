'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '../ui/Icon.jsx';

const KEY = 'aio_announcement_dismissed';
export function AnnouncementBar({ announcement }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem(KEY) === announcement?.text) setHidden(true); } catch { /* storage unavailable */ }
  }, [announcement?.text]);
  if (!announcement || hidden) return null;
  return (
    <div className="relative bg-gold-200 text-night">
      <div className="container-x flex min-h-10 items-center justify-center gap-3 py-2 pr-10 text-center text-[0.85rem]">
        <p>
          {announcement.text}{' '}
          {announcement.link && <Link href={announcement.link.href} className="font-semibold underline underline-offset-4">{announcement.link.label}</Link>}
        </p>
      </div>
      <button type="button" className="absolute top-1/2 right-2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full hover:bg-night/10" aria-label="Dismiss announcement"
        onClick={() => { setHidden(true); try { localStorage.setItem(KEY, announcement.text); } catch { /* ignore */ } }}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
