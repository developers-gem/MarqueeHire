'use client';
import { srcSet, mediaUrl } from '../../lib/media.js';
import { cn } from '../../lib/format.js';

/**
 * Responsive, CLS-safe image for API media objects.
 * - width/height always set (aspect ratio reserved), blur-up placeholder from the API
 * - `priority` for the LCP image (eager + fetchpriority=high), lazy otherwise
 * - focal point → object-position so editors control crops
 */
export function Img({ media, sizes = '100vw', priority = false, className, imgClassName, fill = false, alt, rounded, contain = false }) {
  if (!media?.src) return <div className={cn('bg-stone', fill && 'absolute inset-0', className)} aria-hidden="true" />;
  // an aspect-ratio class on the wrapper means "crop to this box" (object-cover)
  const cover = fill || /\baspect-/.test(className || '');
  const pos = media.focal ? `${media.focal.x}% ${media.focal.y}%` : undefined;
  // cut-out product shots: plain white backdrop, no blur halo
  const placeholder = contain ? { backgroundColor: '#fff' } : media.blurDataUrl ? { backgroundImage: `url(${media.blurDataUrl})`, backgroundSize: 'cover', backgroundPosition: pos || 'center' } : { backgroundColor: media.dominantColor || '#f1ece4' };
  const img = (
    <img
      src={mediaUrl(media, 1280)}
      srcSet={srcSet(media)}
      sizes={sizes}
      width={media.width}
      height={media.height}
      alt={alt ?? media.alt ?? ''}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      style={{ objectPosition: pos }}
      className={cn(cover ? cn('absolute inset-0 h-full w-full', contain ? 'object-contain p-[8%] mix-blend-multiply' : 'object-cover') : 'h-auto w-full', imgClassName)}
    />
  );
  return (
    <div className={cn('overflow-hidden', fill ? 'absolute inset-0' : 'relative', rounded, className)} style={placeholder}>
      {img}
    </div>
  );
}
