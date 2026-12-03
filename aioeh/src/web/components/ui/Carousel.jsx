'use client';
import { useCallback, useEffect, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { Icon } from './Icon.jsx';
import { cn } from '../../lib/format.js';

/**
 * Accessible carousel (WAI-ARIA carousel pattern): labelled region, slide roles,
 * prev/next buttons, dot navigation, keyboard arrows, swipe. No autoplay (WCAG 2.2.2).
 */
export function Carousel({ label, children, slideClassName = 'basis-full sm:basis-1/2 lg:basis-1/3', dark = false, align = 'start' }) {
  const slides = Array.isArray(children) ? children : [children];
  const [ref, api] = useEmblaCarousel({ align, loop: false, slidesToScroll: 1, containScroll: 'trimSnaps' });
  const [state, setState] = useState({ prev: false, next: slides.length > 1, index: 0, snaps: [] });

  const sync = useCallback(() => {
    if (!api) return;
    setState({ prev: api.canScrollPrev(), next: api.canScrollNext(), index: api.selectedScrollSnap(), snaps: api.scrollSnapList() });
  }, [api]);
  useEffect(() => {
    if (!api) return;
    sync();
    api.on('select', sync).on('reInit', sync);
    return () => void api.off('select', sync).off('reInit', sync);
  }, [api, sync]);

  const onKey = (e) => {
    if (e.key === 'ArrowLeft') api?.scrollPrev();
    if (e.key === 'ArrowRight') api?.scrollNext();
  };
  const btn = cn('grid h-12 w-12 place-items-center rounded-full border transition disabled:opacity-30', dark ? 'border-white/30 text-white hover:bg-white hover:text-ink' : 'border-ink/15 text-ink hover:border-brand-700 hover:bg-brand-700 hover:text-white');

  return (
    <div role="group" aria-roledescription="carousel" aria-label={label} onKeyDown={onKey}>
      <div ref={ref} className="overflow-hidden">
        <div className="-ml-5 flex touch-pan-y">
          {slides.map((child, i) => (
            <div key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} className={cn('min-w-0 shrink-0 grow-0 pl-5', slideClassName)}>
              {child}
            </div>
          ))}
        </div>
      </div>
      {state.snaps.length > 1 && (
        <div className="mt-8 flex items-center justify-between gap-4">
          <div className="flex flex-wrap gap-0.5">
            {state.snaps.map((_, i) => (
              <button key={i} type="button" onClick={() => api?.scrollTo(i)} aria-label={`Go to slide group ${i + 1}`} aria-current={i === state.index ? 'true' : undefined} className="grid h-6 min-w-6 place-items-center">
                <span className={cn('block h-2 rounded-full transition-all', i === state.index ? cn('w-8', dark ? 'bg-gold-300' : 'bg-brand-700') : cn('w-2', dark ? 'bg-white/30' : 'bg-ink/20'))} />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className={btn} onClick={() => api?.scrollPrev()} disabled={!state.prev} aria-label="Previous"><Icon name="chevron-left" /></button>
            <button type="button" className={btn} onClick={() => api?.scrollNext()} disabled={!state.next} aria-label="Next"><Icon name="chevron-right" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
