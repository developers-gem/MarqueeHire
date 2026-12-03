'use client';
import { useEffect, useState } from 'react';
import { Img } from '../components/ui/Img.jsx';
import { CtaGroup } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Breadcrumbs } from '../components/ui/Breadcrumbs.jsx';
import { cn } from '../lib/format.js';

const HEIGHT = { full: 'min-h-[88svh] lg:min-h-[94svh]', large: 'min-h-[72svh] lg:min-h-[80svh]', medium: 'min-h-[56svh]' };

/**
 * Full-bleed hero. Variants: image | slider (cross-fade, pausable) | video (muted background,
 * poster image, disabled for reduced-motion/save-data). Sits under the transparent header.
 */
export function Hero({ data, headingLevel: H = 'h1' }) {
  const slides = data.variant === 'slider' && data.slides?.length ? data.slides : [data.media];
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [motionOk, setMotionOk] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saveData = navigator.connection?.saveData;
    setMotionOk(!reduce && !saveData);
    if (reduce) setPlaying(false);
  }, []);
  useEffect(() => {
    if (!playing || slides.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % slides.length), 7000);
    return () => clearInterval(t);
  }, [playing, slides.length]);

  return (
    <section className={cn('relative -mt-[var(--header-h)] flex items-end overflow-hidden bg-night text-white', HEIGHT[data.height])} aria-label="Introduction">
      <div className="absolute inset-0">
        {slides.map((m, idx) => (
          <div key={m?.id || idx} className={cn('absolute inset-0 transition-opacity duration-[1600ms]', idx === i ? 'opacity-100' : 'opacity-0')} aria-hidden={idx !== i}>
            <div className={cn('absolute inset-0', idx === i && motionOk && 'animate-kenburns')}>
              <Img media={m} fill priority={idx === 0} sizes="100vw" />
            </div>
          </div>
        ))}
        {data.variant === 'video' && data.video && motionOk && (
          <video className="absolute inset-0 h-full w-full object-cover" src={data.video} poster={slides[0]?.src} autoPlay muted loop playsInline aria-hidden="true" />
        )}
        <div className="absolute inset-0" style={{ background: `linear-gradient(90deg, rgb(23 15 32 / ${data.overlay / 100 + 0.25}) 0%, rgb(23 15 32 / ${data.overlay / 100}) 45%, rgb(23 15 32 / ${Math.max(0, data.overlay / 100 - 0.3)}) 100%)` }} />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-night/70 to-transparent" />
        <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-night/60 to-transparent" />
      </div>
      <div className={cn('container-x relative pt-40 pb-20 sm:pb-24 lg:pb-28', data.align === 'center' && 'text-center')}>
        <div className={cn('max-w-4xl', data.align === 'center' && 'mx-auto')}>
          {data.eyebrow && <p className="eyebrow mb-6 animate-fade-up text-gold-300">{data.eyebrow}</p>}
          <H className={cn('animate-fade-up text-white [animation-delay:120ms]', data.height === 'full' ? 'text-display' : 'text-h1')}>
            {data.heading}
            {data.headingAccent && (
              <>
                {' '}
                <span className="accent-serif block font-medium text-gold-200 sm:inline">{data.headingAccent}</span>
              </>
            )}
          </H>
          {data.subheading && <p className="text-lead mt-6 max-w-2xl animate-fade-up text-white/85 [animation-delay:240ms]">{data.subheading}</p>}
          <CtaGroup ctas={data.ctas} className={cn('mt-10 animate-fade-up [animation-delay:360ms]', data.align === 'center' && 'justify-center')} />
        </div>
      </div>
      {slides.length > 1 && (
        <div className="absolute right-4 bottom-6 flex items-center gap-3 sm:right-8 lg:right-10">
          <div className="hidden gap-2 sm:flex">
            {slides.map((_, idx) => (
              // 24px-tall hit area (WCAG 2.5.8 target size) around the slim visual bar
              <button key={idx} type="button" onClick={() => setI(idx)} aria-label={`Show image ${idx + 1}`} aria-current={idx === i ? 'true' : undefined} className="group grid h-6 place-items-center">
                <span className={cn('block h-1 rounded-full transition-all', idx === i ? 'w-10 bg-gold-300' : 'w-6 bg-white/40 group-hover:bg-white/70')} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPlaying(!playing)} className="grid h-10 w-10 place-items-center rounded-full border border-white/30 text-white hover:bg-white/10" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>
            <Icon name={playing ? 'pause' : 'play'} size={16} />
          </button>
        </div>
      )}
    </section>
  );
}

/** Inner-page header: image-backed (dark) or plain ivory, always carries the page H1 + breadcrumbs. */
export function PageHeader({ data, headingLevel: H = 'h1', breadcrumbs }) {
  const hasImage = Boolean(data.media);
  return (
    <section className={cn('relative overflow-hidden', hasImage ? '-mt-[var(--header-h)] bg-night text-white' : 'bg-ivory')}>
      {hasImage && (
        <div className="absolute inset-0">
          <Img media={data.media} fill priority sizes="100vw" />
          <div className="absolute inset-0 bg-gradient-to-r from-night/90 via-night/65 to-night/30" />
        </div>
      )}
      <div className={cn('container-x relative', hasImage ? 'pt-44 pb-20 lg:pt-52 lg:pb-24' : 'pt-14 pb-14 lg:pt-20 lg:pb-16')}>
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} light={hasImage} className="mb-6" />}
        <div className="max-w-3xl">
          {data.eyebrow && <p className={cn('eyebrow mb-4', hasImage ? 'text-gold-300' : 'text-brand-600')}>{data.eyebrow}</p>}
          <H className={cn('text-h1', hasImage && 'text-white')}>{data.heading}</H>
          {data.subheading && <p className={cn('text-lead mt-5', hasImage ? 'text-white/85' : 'text-body')}>{data.subheading}</p>}
          <CtaGroup ctas={data.ctas} className="mt-8" />
        </div>
      </div>
    </section>
  );
}
