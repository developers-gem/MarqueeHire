'use client';
import { lazy, Suspense, useState } from 'react';
import { Section, SectionHeading, surfaceOf } from '../components/ui/Section.jsx';
import { Img } from '../components/ui/Img.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Reveal } from '../components/ui/Reveal.jsx';
import { ButtonLink, CtaGroup } from '../components/ui/Button.jsx';
import { Carousel } from '../components/ui/Carousel.jsx';
import { TestimonialCard, AlbumCard, PostCard, JobCard } from '../components/content/Cards.jsx';
import { CategoryCard, ProductCard } from '../components/catalogue/Cards.jsx';
import { EmptyState, Spinner } from '../components/ui/States.jsx';

// Form engine (React Hook Form + Zod) is code-split: only pages with a form block download it.
const DynamicForm = lazy(() => import('../components/forms/DynamicForm.jsx').then((m) => ({ default: m.DynamicForm })));
const ContactForm = lazy(() => import('../components/forms/ContactForm.jsx').then((m) => ({ default: m.ContactForm })));
import { useSite } from '../hooks/site.js';
import { cn } from '../lib/format.js';

const hid = (b) => `${b.id}-title`;
const Cta = ({ cta }) =>
  cta ? (
    <div className="mt-12 text-center">
      <ButtonLink href={cta.href} variant={cta.variant || 'secondary'} arrow>{cta.label}</ButtonLink>
    </div>
  ) : null;

export function CategoryShowcase({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
          {d.items.map((c, i) => (
            <Reveal as="li" key={c.slug} delay={(i % 4) * 60}><CategoryCard c={c} /></Reveal>
          ))}
        </ul>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function ProductShowcase({ block }) {
  const d = block.data;
  if (!d.items.length) return null;
  const few = d.items.length <= 3;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        {few ? (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {d.items.map((p, i) => <Reveal as="li" key={p.id} delay={i * 80}><ProductCard p={p} /></Reveal>)}
          </ul>
        ) : (
          <Carousel label={d.heading} slideClassName="basis-[80%] sm:basis-1/2 lg:basis-1/4">
            {d.items.map((p) => <ProductCard key={p.id} p={p} />)}
          </Carousel>
        )}
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function Testimonials({ block }) {
  const d = block.data;
  if (!d.items.length) return null;
  const dark = ['dark', 'brand'].includes(surfaceOf(block));
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <Carousel label={d.heading} dark={dark} slideClassName="basis-[88%] sm:basis-1/2 lg:basis-1/3">
          {d.items.map((t) => <TestimonialCard key={t.id} t={t} dark={dark} />)}
        </Carousel>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function GalleryShowcase({ block }) {
  const d = block.data;
  if (!d.items.length) return null;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {d.items.map((a, i) => <Reveal as="li" key={a.slug} delay={(i % 3) * 80}><AlbumCard a={a} /></Reveal>)}
        </ul>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function LatestPosts({ block }) {
  const d = block.data;
  if (!d.items.length) return null;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} eyebrow={d.eyebrow} heading={d.heading} intro={d.intro} />
        <ul className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {d.items.map((p, i) => <Reveal as="li" key={p.id} delay={i * 80}><PostCard p={p} /></Reveal>)}
        </ul>
        <Cta cta={d.cta} />
      </div>
    </Section>
  );
}

export function CtaBanner({ block }) {
  const d = block.data;
  const site = useSite()?.site;
  return (
    <section aria-labelledby={hid(block)} className="relative isolate overflow-hidden bg-night text-white">
      {d.media && (
        <div className="absolute inset-0 -z-10">
          <Img media={d.media} fill sizes="100vw" />
          <div className="absolute inset-0 bg-gradient-to-r from-brand-950/95 via-brand-900/80 to-night/50" />
        </div>
      )}
      <div className="container-x py-24 lg:py-32">
        <Reveal className="max-w-2xl">
          {d.eyebrow && <p className="eyebrow mb-4 text-gold-300">{d.eyebrow}</p>}
          <h2 id={hid(block)} className="text-h2 text-white">{d.heading}</h2>
          {d.text && <p className="text-lead mt-6 text-white/80">{d.text}</p>}
          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <CtaGroup ctas={d.ctas.map((c, i) => ({ ...c, variant: i === 0 ? 'gold' : 'light' }))} />
            {d.phone && site && (
              <a href={site.phone.href} className="group flex items-center gap-3 text-white">
                <span className="grid h-12 w-12 place-items-center rounded-full border border-white/30 transition group-hover:border-gold-300 group-hover:text-gold-300"><Icon name="phone" size={20} /></span>
                <span><span className="block text-xs tracking-[0.14em] text-white/60 uppercase">Call us</span><span className="text-lg font-bold">{site.phone.display}</span></span>
              </a>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Faq({ block }) {
  const d = block.data;
  const [open, setOpen] = useState(0);
  if (!d.items.length) return null;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-4">
          {d.eyebrow && <p className="eyebrow mb-4">{d.eyebrow}</p>}
          <h2 id={hid(block)} className="text-h2">{d.heading}</h2>
          <div className="rule" />
          {d.intro && <p className="mt-6">{d.intro}</p>}
        </div>
        <div className="divide-y divide-line border-y border-line lg:col-span-8">
          {d.items.map((f, i) => {
            const id = `${block.id}-${f.id}`;
            const isOpen = open === i;
            return (
              <div key={f.id}>
                <h3>
                  <button type="button" id={`${id}-q`} aria-expanded={isOpen} aria-controls={`${id}-a`} onClick={() => setOpen(isOpen ? -1 : i)}
                    className="flex w-full items-center justify-between gap-6 py-6 text-left text-lg font-bold text-ink transition hover:text-brand-700">
                    {f.question}
                    <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line transition', isOpen && 'rotate-45 border-brand-700 bg-brand-700 text-white')}><Icon name="plus" size={18} /></span>
                  </button>
                </h3>
                {/* answers stay in the DOM (hidden attr) so they are crawlable */}
                <div id={`${id}-a`} role="region" aria-labelledby={`${id}-q`} hidden={!isOpen} className="prose-aio pb-6 pr-12" dangerouslySetInnerHTML={{ __html: f.answer }} />
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}

export function FormBlock({ block }) {
  const d = block.data;
  const site = useSite()?.site;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x grid gap-12 lg:grid-cols-12 lg:gap-16">
        <div className={d.aside === 'contact' ? 'lg:col-span-8' : 'lg:col-span-12'}>
          {d.eyebrow && <p className="eyebrow mb-4">{d.eyebrow}</p>}
          <h2 id={hid(block)} className="text-h2">{d.heading}</h2>
          <div className="rule" />
          {d.intro && <p className="mt-6 max-w-2xl">{d.intro}</p>}
          <div className="mt-10">
            <Suspense fallback={<Spinner label="Loading form…" />}>
              {d.form?.key === 'contact' ? <ContactForm form={d.form} /> : <DynamicForm form={d.form} />}
            </Suspense>
          </div>
        </div>
        {d.aside === 'contact' && site && (
          <aside className="lg:col-span-4" aria-label="Other ways to reach us">
            <div className="sticky top-32 space-y-6 rounded-3xl bg-night p-8 text-white/80">
              <p className="eyebrow text-gold-300">Prefer to talk?</p>
              <a href={site.phone.href} className="block text-3xl font-bold tracking-tight text-white hover:text-gold-300">{site.phone.display}</a>
              <p className="text-[0.95rem]">{site.responsePromise}</p>
              <ul className="space-y-4 border-t border-white/10 pt-6 text-[0.95rem]">
                <li className="flex gap-3"><Icon name="mail" size={20} className="mt-0.5 text-gold-300" /><a href={`mailto:${site.email}`} className="hover:text-white">{site.email}</a></li>
                <li className="flex gap-3"><Icon name="pin" size={20} className="mt-0.5 text-gold-300" /><span>{site.address.lines.join(', ')}</span></li>
                <li className="flex gap-3"><Icon name="award" size={20} className="mt-0.5 text-gold-300" /><span>Irish Wedding Specialist Supplier of the Year 2020</span></li>
              </ul>
            </div>
          </aside>
        )}
      </div>
    </Section>
  );
}

export function JobList({ block }) {
  const d = block.data;
  return (
    <Section surface={surfaceOf(block)} labelledBy={hid(block)}>
      <div className="container-x">
        <SectionHeading id={hid(block)} heading={d.heading} intro={d.intro} />
        {d.items.length ? (
          <ul className="mx-auto max-w-4xl space-y-4">{d.items.map((j) => <li key={j.id}><JobCard j={j} /></li>)}</ul>
        ) : (
          <EmptyState title="No open roles right now" text="We’re always happy to hear from great people — send your CV to info@allinoneeventhire.ie." />
        )}
      </div>
    </Section>
  );
}
