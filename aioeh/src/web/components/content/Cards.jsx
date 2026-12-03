'use client';
import Link from 'next/link';
import { Img } from '../ui/Img.jsx';
import { Icon } from '../ui/Icon.jsx';
import { formatDate, cn } from '../../lib/format.js';

const EVENT_LABEL = { wedding: 'Wedding', party: 'Party', corporate: 'Corporate', festival: 'Festival & events', 'long-term': 'Long term hire' };

export function TestimonialCard({ t, dark = false, clamp = true }) {
  return (
    <figure className={cn('flex h-full flex-col rounded-2xl p-7 sm:p-8', dark ? 'bg-white/5 ring-1 ring-white/10' : 'bg-white shadow-card')}>
      <Icon name="quote" size={34} className="text-gold-400" strokeWidth={1.2} />
      {t.headline && <p className={cn('mt-4 text-lg font-bold', dark ? 'text-white' : 'text-ink')}>{t.headline}</p>}
      <blockquote className={cn('mt-3 flex-1 text-[1rem] leading-relaxed', clamp && 'line-clamp-[9]', dark ? 'text-white/80' : 'text-body')}>
        <p>“{t.quote}”</p>
      </blockquote>
      <figcaption className={cn('mt-6 border-t pt-5', dark ? 'border-white/10' : 'border-line')}>
        <span className={cn('block font-semibold', dark ? 'text-white' : 'text-ink')}>{t.author}</span>
        <span className={cn('text-sm', dark ? 'text-white/60' : 'text-muted')}>{[EVENT_LABEL[t.eventType], t.location].filter(Boolean).join(' · ')}</span>
      </figcaption>
    </figure>
  );
}

export function AlbumCard({ a, sizes = '(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw', headingLevel: H = 'h3' }) {
  return (
    <Link href={a.href} className="img-zoom group relative block aspect-[4/3] overflow-hidden rounded-2xl">
      <Img media={a.cover} fill sizes={sizes} />
      <div className="absolute inset-0 bg-gradient-to-t from-night/80 via-night/10 to-transparent transition group-hover:from-night/90" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 text-white">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-gold-300 uppercase">{a.count} photos</p>
          <H className="mt-1 text-xl font-bold text-white">{a.title}</H>
        </div>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/40 transition group-hover:border-gold-300 group-hover:bg-gold-300 group-hover:text-night"><Icon name="arrow" size={18} /></span>
      </div>
    </Link>
  );
}

export function PostCard({ p, headingLevel: H = 'h3' }) {
  return (
    <article className="group relative flex h-full flex-col">
      <div className="img-zoom relative aspect-[3/2] overflow-hidden rounded-2xl bg-stone">
        {p.image ? <Img media={p.image} fill sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" /> : <div className="absolute inset-0 grid place-items-center bg-brand-800 text-gold-300"><Icon name="sparkle" size={40} /></div>}
      </div>
      <p className="mt-5 text-sm text-muted"><time dateTime={p.publishedAt}>{formatDate(p.publishedAt)}</time></p>
      <H className="mt-2 text-xl leading-snug font-bold text-ink transition group-hover:text-brand-700">
        <Link href={p.href} className="after:absolute after:inset-0">{p.title}</Link>
      </H>
      <p className="mt-2 line-clamp-3 text-[0.95rem] text-muted">{p.excerpt}</p>
    </article>
  );
}

export function JobCard({ j }) {
  return (
    <article className="group relative flex flex-col gap-4 rounded-2xl border border-line bg-white p-7 transition hover:border-brand-300 hover:shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-xl font-bold text-ink group-hover:text-brand-700"><Link href={j.href} className="after:absolute after:inset-0">{j.title}</Link></h3>
        <p className="mt-1 text-sm text-muted">{j.location} · {j.type}</p>
        <p className="mt-3 max-w-2xl text-[0.95rem]">{j.summary}</p>
      </div>
      <span className="link-arrow shrink-0">View role <Icon name="arrow" size={16} /></span>
    </article>
  );
}
