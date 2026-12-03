'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Section, SectionHeading, surfaceOf } from '../components/ui/Section.jsx';
import { Img } from '../components/ui/Img.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Reveal } from '../components/ui/Reveal.jsx';
import { RichText } from '../components/ui/RichText.jsx';
import { ButtonLink, CtaGroup } from '../components/ui/Button.jsx';
import { cn } from '../lib/format.js';

const hid = (b) => `${b.id}-title`;
const Cta = ({ cta }) => (cta ? <div className="mt-12 text-center"><ButtonLink href={cta.href} variant={cta.variant || 'secondary'} arrow>{cta.label}</ButtonLink></div> : null);

/** Full-bleed photograph with optional overlay text and subtle parallax. */
export function FullWidthImage({ block }) {
  const d = block.data;
  const ref = useRef(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    if (!d.parallax || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const on = () => { const r = ref.current?.getBoundingClientRect(); if (r) setShift(Math.max(-60, Math.min(60, (r.top + r.height / 2 - window.innerHeight / 2) * -0.12))); };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [d.parallax]);
  const h = { short: 'h-[40svh] min-h-72', medium: 'h-[60svh] min-h-96', tall: 'h-[82svh] min-h-[28rem]' }[d.height];
  const hasText = d.heading || d.text || d.ctas?.length;
  return (
    <section ref={ref} aria-labelledby={d.heading ? hid(block) : undefined} aria-label={d.heading ? undefined : d.media?.alt || 'Image'} className={cn('relative isolate overflow-hidden bg-night', h)}>
      <div className="absolute -inset-y-16 inset-x-0 -z-10 will-change-transform" style={{ transform: `translate3d(0, ${shift}px, 0)` }}>
        <Img media={d.media} fill sizes="100vw" />
      </div>
      {hasText && (
        <>
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-night/80 via-night/30 to-night/10" />
          <div className={cn('container-x flex h-full', d.textPosition === 'center' ? 'items-center justify-center text-center' : 'items-end pb-14')}>
            <Reveal className="max-w-2xl text-white">
              {d.heading && <h2 id={hid(block)} className="text-h2 text-white">{d.heading}</h2>}
              {d.text && <p className="text-lead mt-4 text-white/85">{d.text}</p>}
              <CtaGroup ctas={d.ctas.map((c, i) => ({ ...c, variant: i === 0 ? 'gold' : 'light' }))} center={d.textPosition === 'center'} className="mt-8" />
            </Reveal>
          </div>
        </>
      )}
    </section>
  );
}

/** YouTube/Vimeo (privacy-enhanced, loaded on click/consent) or an uploaded MP4. */
export function Video({ block }) {
  const d = block.data;
  const [play, setPlay] = useState(false);
  const ratio = { '16/9': 'aspect-video', '4/3': 'aspect-[4/3]', '21/9': 'aspect-[21/9]', '1/1': 'aspect-square' }[d.aspect];
  return (
    <Section surface={surfaceOf(block)} labelledBy={d.heading ? hid(block) : undefined}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <Reveal as="figure" className="mx-auto max-w-5xl">
          <div className={cn('relative overflow-hidden rounded-3xl bg-night shadow-lift', ratio)}>
            {d.file?.src ? (
              <video className="absolute inset-0 h-full w-full object-cover" controls preload="metadata" playsInline poster={d.poster?.src} src={d.file.src}>
                <track kind="captions" />
              </video>
            ) : d.embedUrl && play ? (
              <iframe className="absolute inset-0 h-full w-full" src={`${d.embedUrl}${d.embedUrl.includes('?') ? '&' : '?'}autoplay=1`} title={d.heading || d.caption || 'Video'} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen loading="lazy" />
            ) : d.embedUrl ? (
              <button type="button" onClick={() => setPlay(true)} className="group absolute inset-0 grid place-items-center text-white" aria-label={`Play video${d.heading ? `: ${d.heading}` : ''}`}>
                {d.poster && <Img media={d.poster} fill sizes="(min-width:1024px) 960px, 100vw" />}
                <span className="absolute inset-0 bg-night/35 transition group-hover:bg-night/20" />
                <span className="relative grid h-20 w-20 place-items-center rounded-full bg-white/95 text-brand-700 shadow-lift transition group-hover:scale-110"><Icon name="play" size={32} /></span>
                <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs text-white/80">Loads video from a third-party provider</span>
              </button>
            ) : (
              <p className="absolute inset-0 grid place-items-center text-white/70">Video unavailable</p>
            )}
          </div>
          {d.caption && <figcaption className="mt-4 text-center text-sm text-muted">{d.caption}</figcaption>}
        </Reveal>
      </div>
    </Section>
  );
}

export function Team({ block }) {
  const d = block.data;
  if (!d.items?.length) return null;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {d.items.map((m, i) => (
            <Reveal as="li" key={m.id} delay={(i % 4) * 70} className="text-center">
              <div className="mx-auto aspect-[4/5] w-full max-w-64 overflow-hidden rounded-2xl bg-stone">
                {m.photo ? <Img media={m.photo} fill={false} className="aspect-[4/5]" sizes="256px" /> : <div className="grid h-full place-items-center text-4xl font-bold text-brand-300">{m.name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</div>}
              </div>
              <h3 className="mt-5 text-xl font-bold">{m.name}</h3>
              {m.role && <p className="text-sm font-semibold text-brand-600">{m.role}</p>}
              {m.bio && <p className="mx-auto mt-2 max-w-xs text-[0.95rem] text-muted">{m.bio}</p>}
              {(m.phone || m.email) && (
                <p className="mt-3 flex justify-center gap-3 text-sm">
                  {m.phone && <a href={`tel:${m.phone.replace(/\s+/g, '')}`} className="link-arrow">{m.phone}</a>}
                  {m.email && <a href={`mailto:${m.email}`} className="link-arrow">Email</a>}
                </p>
              )}
            </Reveal>
          ))}
        </ul>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function CaseStudyCard({ c, headingLevel: H = 'h3' }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-card">
      <div className="img-zoom relative aspect-[4/3] overflow-hidden bg-stone">
        {c.cover ? <Img media={c.cover} fill sizes="(min-width:1024px) 33vw, 100vw" /> : <div className="absolute inset-0 grid place-items-center bg-brand-800 text-gold-300"><Icon name="tent" size={42} /></div>}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">{[c.eventType, c.location, c.guests ? `${c.guests} guests` : null].filter(Boolean).join(' · ')}</p>
        <H className="mt-2 text-xl font-bold text-ink group-hover:text-brand-700"><Link href={c.href} className="after:absolute after:inset-0">{c.title}</Link></H>
        {c.summary && <p className="mt-2 line-clamp-3 text-[0.95rem] text-muted">{c.summary}</p>}
      </div>
    </article>
  );
}

export function CaseStudies({ block }) {
  const d = block.data;
  if (!d.items?.length) return null;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {d.items.map((c, i) => <Reveal as="li" key={c.id} delay={(i % 3) * 80}><CaseStudyCard c={c} /></Reveal>)}
        </ul>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

/** Sanitised by the API on save and on output (strict allowlist; trusted iframe hosts only). */
export function CustomHtml({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={d.heading ? hid(block) : undefined}>
      <div className={d.width === 'wide' ? 'container-x' : 'container-narrow'}>
        {d.heading && <h2 id={hid(block)} className="text-h2 mb-8">{d.heading}</h2>}
        <RichText html={d.html} className="custom-embed" />
      </div>
    </Section>
  );
}
