'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Section, SectionHeading, surfaceOf } from '../components/ui/Section.jsx';
import { Img } from '../components/ui/Img.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Reveal } from '../components/ui/Reveal.jsx';
import { RichText } from '../components/ui/RichText.jsx';
import { ButtonLink, CtaGroup } from '../components/ui/Button.jsx';
import { GalleryGrid } from '../components/ui/Lightbox.jsx';
import { useSite } from '../hooks/site.js';
import { cn } from '../lib/format.js';
import { readConsent } from '../components/layout/CookieConsent.jsx';

const hid = (b) => `${b.id}-title`;
const Cta = ({ cta, center = true }) =>
  cta ? (
    <div className={cn('mt-12', center && 'text-center')}>
      <ButtonLink href={cta.href} variant={cta.variant || 'secondary'} arrow>{cta.label}</ButtonLink>
    </div>
  ) : null;

export function TrustBar({ block }) {
  const { items } = block.data;
  return (
    <section aria-label="Why clients trust us" className="border-b border-line bg-white">
      <div className="container-x">
        <ul className="no-scrollbar -mx-4 flex snap-x gap-x-10 overflow-x-auto px-4 py-6 lg:mx-0 lg:grid lg:gap-6 lg:overflow-visible lg:px-0" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map((it) => (
            <li key={it.label} className="flex shrink-0 snap-start items-center gap-3 lg:justify-center">
              <Icon name={it.icon} size={26} className="shrink-0 text-gold-500" strokeWidth={1.4} />
              <span className="text-[0.82rem] leading-tight font-semibold tracking-[0.04em] text-ink uppercase">{it.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Intro({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
        <Reveal className={cn('lg:col-span-6', d.mediaPosition === 'left' && 'lg:order-2')}>
          {d.eyebrow && <p className="eyebrow mb-4">{d.eyebrow}</p>}
          <h2 id={hid(block)} className="text-h2">{d.heading}</h2>
          <div className="rule" />
          <RichText html={d.body} className="text-lead mt-8" />
          {d.bullets.length > 0 && (
            <ul className="mt-8 space-y-3">
              {d.bullets.map((b) => (
                <li key={b} className="flex gap-3 font-medium text-ink"><Icon name="check" size={22} className="mt-0.5 shrink-0 text-gold-500" />{b}</li>
              ))}
            </ul>
          )}
          {d.quote && (
            <figure className="mt-10 border-l-2 border-gold-500 pl-6">
              <blockquote className="accent-serif text-2xl text-ink">“{d.quote.text}”</blockquote>
              <figcaption className="mt-3 text-sm font-semibold">{d.quote.author}</figcaption>
            </figure>
          )}
          <CtaGroup ctas={d.ctas} className="mt-10" />
        </Reveal>
        {d.media && (
          <Reveal delay={150} className={cn('relative lg:col-span-6', d.mediaPosition === 'left' && 'lg:order-1')}>
            <Img media={d.media} sizes="(min-width:1024px) 45vw, 100vw" className="aspect-[4/5] sm:aspect-[5/4] lg:aspect-[4/5]" rounded="rounded-3xl" />
            {d.secondaryMedia && (
              <div className="absolute -bottom-8 -left-4 hidden w-[46%] overflow-hidden rounded-2xl border-8 border-white shadow-lift sm:block lg:-left-12">
                <Img media={d.secondaryMedia} sizes="300px" className="aspect-[4/3]" />
              </div>
            )}
          </Reveal>
        )}
      </div>
    </Section>
  );
}

export function MediaText({ block }) {
  const d = block.data;
  const left = d.mediaPosition === 'left';
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
        <Reveal className={cn(left && 'lg:order-2')}>
          {d.eyebrow && <p className="eyebrow mb-4">{d.eyebrow}</p>}
          <h2 id={hid(block)} className="text-h2">{d.heading}</h2>
          <div className="rule" />
          <RichText html={d.body} className="mt-8 text-[1.075rem]" />
          {d.bullets.length > 0 && (
            <ul className="mt-8 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {d.bullets.map((b) => (
                <li key={b} className="flex gap-3 font-medium text-ink"><Icon name="check" size={20} className="mt-0.5 shrink-0 text-gold-500" />{b}</li>
              ))}
            </ul>
          )}
          <CtaGroup ctas={d.ctas} className="mt-10" />
        </Reveal>
        <Reveal delay={120} className={cn(left && 'lg:order-1')}>
          <Img media={d.media} sizes="(min-width:1024px) 50vw, 100vw" className="aspect-[4/3]" rounded="rounded-3xl" />
        </Reveal>
      </div>
    </Section>
  );
}

export function ServiceGrid({ block }) {
  const d = block.data;
  const cols = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[d.columns];
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className={cn('grid gap-5 lg:gap-6', cols)}>
          {d.items.map((it, i) => (
            <Reveal as="li" key={it.href} delay={(i % 3) * 90}>
              <Link href={it.href} className="img-zoom group relative block aspect-[4/5] overflow-hidden rounded-2xl sm:aspect-[4/4.4]">
                <Img media={it.media} fill sizes="(min-width:1024px) 30vw, (min-width:640px) 50vw, 100vw" />
                <div className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-7">
                  <h3 className="text-2xl font-bold text-white">{it.title}</h3>
                  {it.text && <p className="mt-2 max-w-xs text-[0.95rem] text-white/80">{it.text}</p>}
                  <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-gold-300 transition-all group-hover:gap-3">Discover <Icon name="arrow" size={16} /></span>
                </div>
              </Link>
            </Reveal>
          ))}
        </ul>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function PhotoMosaic({ block }) {
  const d = block.data;
  const imgs = d.images.slice(0, 7);
  // editorial mosaic: big feature + supporting tiles (falls back to a simple grid on mobile)
  const spans = ['lg:col-span-6 lg:row-span-2', 'lg:col-span-3', 'lg:col-span-3', 'lg:col-span-3', 'lg:col-span-3', 'lg:col-span-6', 'lg:col-span-6'];
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <div className="grid auto-rows-[180px] grid-cols-2 gap-3 sm:auto-rows-[220px] sm:gap-4 lg:auto-rows-[200px] lg:grid-cols-12">
          {imgs.map((m, i) => (
            <Reveal key={m.id} delay={i * 60} className={cn('img-zoom relative overflow-hidden rounded-2xl', spans[i], i === 0 && 'col-span-2 row-span-2')}>
              <Img media={m} fill sizes={i === 0 ? '(min-width:1024px) 50vw, 100vw' : '(min-width:1024px) 25vw, 50vw'} />
            </Reveal>
          ))}
        </div>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function Features({ block }) {
  const d = block.data;
  const cols = { 2: 'md:grid-cols-2', 3: 'md:grid-cols-2 lg:grid-cols-3', 4: 'md:grid-cols-2 lg:grid-cols-4' }[d.columns];
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className={cn('grid gap-5', cols)}>
          {d.items.map((it, i) => (
            <Reveal as="li" key={it.title} delay={(i % 3) * 80} className="rounded-2xl bg-white p-7 shadow-card sm:p-8">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name={it.icon} size={26} strokeWidth={1.5} /></span>
              <h3 className="mt-6 text-xl font-bold">{it.title}</h3>
              <p className="mt-2 text-[0.98rem] text-muted">{it.text}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </Section>
  );
}

export function Stats({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)} className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -right-40 h-[32rem] w-[32rem] rounded-full bg-brand-500/25 blur-3xl" />
      <div className="container-x relative">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <dl className={cn('grid gap-px overflow-hidden rounded-3xl bg-white/10 sm:grid-cols-2', d.items.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
          {d.items.map((s, i) => (
            <Reveal key={s.label} delay={i * 90} className="flex flex-col bg-brand-800 p-8 text-center lg:p-10">
              <dt className="order-2 mt-3 font-semibold text-white">{s.label}</dt>
              <dd className="order-1 text-5xl font-bold tracking-tight text-gold-300 lg:text-6xl">{d.animate ? <CountUp value={s.value} /> : s.value}</dd>
              {s.detail && <dd className="order-3 mt-1 text-sm text-white/65">{s.detail}</dd>}
            </Reveal>
          ))}
        </dl>
        {d.awards.length > 0 && (
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {d.awards.map((a) => (
              <Reveal as="li" key={a.title} className="flex items-center gap-5 rounded-2xl border border-white/15 p-6">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gold-300 text-night"><Icon name="award" size={28} /></span>
                <p><span className="block font-bold text-white">{a.title}</span><span className="text-sm text-white/70">{a.detail}</span></p>
              </Reveal>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

export function Process({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ol className={cn('grid gap-y-10 sm:grid-cols-2', d.steps.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3', d.steps.length > 4 && 'lg:gap-y-14')}>
          {d.steps.map((s, i) => (
            <Reveal as="li" key={s.title} delay={(i % 4) * 90} className="relative px-6 sm:border-l sm:border-line first:sm:border-l-0 lg:[&:nth-child(4n+1)]:border-l-0">
              <span className="block text-5xl font-bold tracking-tight text-brand-700 lg:text-6xl">{String(i + 1).padStart(2, '0')}.</span>
              <h3 className="mt-4 text-xl font-bold">{s.title}</h3>
              <p className="mt-2 text-[0.98rem] text-muted">{s.text}</p>
            </Reveal>
          ))}
        </ol>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function Checklist({ block }) {
  const d = block.data;
  const dark = ['dark', 'brand'].includes(surfaceOf(block));
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className={cn('mx-auto grid max-w-5xl gap-3', { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3' }[d.columns])}>
          {d.items.map((it, i) => (
            <Reveal as="li" key={it} delay={(i % 3) * 60} className={cn('flex items-center gap-4 rounded-xl p-5 font-semibold', dark ? 'bg-white/5 text-white ring-1 ring-white/10' : 'bg-white text-ink shadow-card')}>
              <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', dark ? 'bg-gold-300 text-night' : 'bg-brand-50 text-brand-700')}><Icon name="tick" size={18} strokeWidth={2.2} /></span>
              {it}
            </Reveal>
          ))}
        </ul>
        {d.note && <p className={cn('mx-auto mt-8 max-w-2xl text-center text-[0.95rem]', dark ? 'text-white/70' : 'text-muted')}>{d.note}</p>}
      </div>
    </Section>
  );
}

export function PillList({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className="mx-auto flex max-w-5xl flex-wrap justify-center gap-3">
          {d.items.map((it) => (
            <li key={it} className="rounded-full border border-white/20 px-5 py-2.5 text-[0.95rem] font-semibold text-white">{it}</li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

export function ComparisonTable({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <div className="mx-auto max-w-5xl overflow-x-auto rounded-2xl shadow-card">
          <table className="w-full min-w-[560px] border-collapse bg-white text-left">
            <caption className="sr-only">{d.heading}</caption>
            <thead>
              <tr className="bg-night text-white">
                <th scope="col" className="p-5 text-sm font-semibold">Included</th>
                {d.columns.map((c, i) => <th key={c} scope="col" className={cn('p-5 text-center text-sm font-bold', i === d.columns.length - 1 && 'bg-brand-700')}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.label} className="border-b border-line last:border-0 even:bg-ivory/60">
                  <th scope="row" className="p-4 pl-5 text-[0.95rem] font-medium text-ink">{r.label}</th>
                  {r.values.map((v, i) => (
                    <td key={i} className="p-4 text-center">
                      {v ? <Icon name="tick" size={20} strokeWidth={2.4} className="inline text-brand-700" label="Included" /> : <span className="text-muted" aria-label="Not included">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.note && <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-muted">{d.note}</p>}
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function RichTextBlock({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} tight>
      <div className={d.width === 'wide' ? 'container-x' : 'container-narrow'}>
        {d.heading && <h2 className="text-h2 mb-8">{d.heading}</h2>}
        <RichText html={d.html} />
      </div>
    </Section>
  );
}

export function ImageGrid({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={d.heading ? hid(block) : undefined}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} />
        <GalleryGrid images={d.images} layout={d.layout} columns={d.columns} label={d.heading || 'Gallery'} />
      </div>
    </Section>
  );
}

export function ContactDetails({ block }) {
  const d = block.data;
  const site = useSite()?.site;
  if (!site) return null;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 id={hid(block)} className="text-h2">{d.heading}</h2>
          <div className="rule" />
          {d.intro && <p className="text-lead mt-6">{d.intro}</p>}
          <ul className="mt-8 space-y-6">
            <li className="flex gap-4"><Icon name="pin" size={24} className="mt-1 text-gold-500" /><div><p className="font-bold text-ink">{site.address.name}</p><div><address className="not-italic">{site.address.lines.map((l) => <span key={l} className="block">{l}</span>)}</address><a href={site.address.mapLink} target="_blank" rel="noopener noreferrer" className="link-arrow mt-2 text-sm">Get directions <Icon name="external" size={14} /></a></div></div></li>
            <li className="flex gap-4"><Icon name="phone" size={24} className="mt-1 text-gold-500" /><div><p className="font-bold text-ink">Phone</p><div><a href={site.phone.href} className="hover:text-brand-700">{site.phone.display}</a></div></div></li>
            <li className="flex gap-4"><Icon name="mail" size={24} className="mt-1 text-gold-500" /><div><p className="font-bold text-ink">Email</p><div><a href={`mailto:${site.email}`} className="hover:text-brand-700">{site.email}</a></div></div></li>
            <li className="flex gap-4"><Icon name="clock" size={24} className="mt-1 text-gold-500" /><div><p className="font-bold text-ink">Opening hours</p><div>{site.hours.map((h) => <span key={h.days} className="block">{h.days}: {h.time}</span>)}</div></div></li>
          </ul>
        </div>
        {d.showMap && <div className="lg:col-span-7"><ConsentMap src={site.address.mapEmbed} link={site.address.mapLink} /></div>}
      </div>
    </Section>
  );
}

/** Google Maps is a third-party embed: loaded only after consent (or an explicit click). */
function ConsentMap({ src, link }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const c = readConsent();
    if (c?.preferences || c?.marketing) setShow(true);
    const on = (e) => (e.detail?.preferences || e.detail?.marketing) && setShow(true);
    window.addEventListener('aio:consent', on);
    return () => window.removeEventListener('aio:consent', on);
  }, []);
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-stone shadow-card">
      {show ? (
        <iframe title="Map showing All in One Event Hire, Clonard Road, Wexford" src={src} className="absolute inset-0 h-full w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
      ) : (
        <div className="absolute inset-0 grid place-items-center p-8 text-center">
          <div>
            <Icon name="map" size={40} className="mx-auto text-brand-600" />
            <p className="mt-4 font-semibold text-ink">Map provided by Google</p>
            <p className="mt-1 max-w-sm text-sm text-muted">Loading the map shares data with Google. You can also open directions in Google Maps.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShow(true)}>Load map</button>
              <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">Open in Google Maps</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Counts numeric stats up when they scroll into view; SSR/no-JS shows the final value. Non-numeric values render as-is. */
function CountUp({ value }) {
  const m = /^(\D*)(\d[\d,]*)(.*)$/.exec(String(value));
  const ref = useRef(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!m || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = Number(m[2].replace(/,/g, ''));
    if (target < 10 || /^(19|20)\d\d$/.test(m[2])) return; // years and tiny numbers stay static
    const el = ref.current;
    let raf;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t) => { const p = Math.min(1, (t - t0) / 1400); setShown(`${m[1]}${Math.round(target * (1 - (1 - p) ** 3)).toLocaleString('en-IE')}${m[3]}`); if (p < 1) raf = requestAnimationFrame(tick); };
      setShown(`${m[1]}0${m[3]}`);
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    if (el.getBoundingClientRect().top > window.innerHeight) io.observe(el); // only animate if not already visible on load
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref}>{shown}</span>;
}
