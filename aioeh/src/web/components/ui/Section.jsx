'use client';
import { createContext, useContext } from 'react';
import { cn } from '../../lib/format.js';
import { Reveal } from './Reveal.jsx';
import { Img } from './Img.jsx';

/** Per-section CMS settings (background, spacing, alignment, width, anchor) provided by BlockRenderer. */
export const SectionSettings = createContext(null);
export const useSectionSettings = () => useContext(SectionSettings);

/** Text styling surface for a block: image backgrounds use the dark (light-on-dark) treatment. */
export const surfaceOf = (block) => {
  const bg = block?.settings?.background;
  return bg === 'image' ? 'dark' : bg || 'white';
};

// full class names so Tailwind can see them
const PT = { none: 'pt-0', sm: 'pt-8 lg:pt-10', md: 'pt-12 lg:pt-16', lg: 'pt-16 sm:pt-20 lg:pt-28', xl: 'pt-24 lg:pt-36' };
const PB = { none: 'pb-0', sm: 'pb-8 lg:pb-10', md: 'pb-12 lg:pb-16', lg: 'pb-16 sm:pb-20 lg:pb-28', xl: 'pb-24 lg:pb-36' };
const WIDTH = { narrow: '920px', default: '1320px', wide: '1560px', full: '100%' };

/** Page section honouring the CMS section settings. */
export function Section({ surface = 'white', id, className, children, tight = false, labelledBy }) {
  const s = useSectionSettings();
  const bg = s?.background || surface || 'white';
  const image = bg === 'image' && s?.backgroundImage;
  const defaultSpacing = !s || (s.spacingTop === 'lg' && s.spacingBottom === 'lg');
  const spacing = defaultSpacing ? (tight ? 'section-tight' : 'section') : cn(PT[s.spacingTop], PB[s.spacingBottom]);
  return (
    <section
      id={s?.anchor || id || undefined}
      aria-labelledby={labelledBy}
      style={s?.container && s.container !== 'default' ? { '--container-max': WIDTH[s.container] } : undefined}
      className={cn(`surface-${image ? 'dark' : bg === 'image' ? 'white' : bg}`, spacing, image && 'relative isolate overflow-hidden', className)}
    >
      {image && (
        <div className="absolute inset-0 -z-10" aria-hidden="true">
          <Img media={s.backgroundImage} fill sizes="100vw" alt="" />
          <div className="absolute inset-0 bg-night" style={{ opacity: (s.overlay ?? 55) / 100 }} />
        </div>
      )}
      {children}
    </section>
  );
}

/** Section heading (eyebrow, large heading, thin gold rule, intro); alignment follows the section setting. */
export function SectionHeading({ id, eyebrow, heading, intro, align, as: H = 'h2', className, size = 'h2' }) {
  const s = useSectionSettings();
  if (!heading) return null;
  const center = (align || s?.align || 'center') === 'center';
  return (
    <Reveal className={cn('mb-10 max-w-3xl lg:mb-14', center && 'mx-auto text-center', className)}>
      {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
      <H id={id} className={size === 'h1' ? 'text-h1' : 'text-h2'}>{heading}</H>
      <div className={cn('rule', center && 'rule-center')} />
      {intro && <p className="text-lead mt-6">{intro}</p>}
    </Reveal>
  );
}
