'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon.jsx';
import { srcSet, mediaUrl } from '../../lib/media.js';
import { cn } from '../../lib/format.js';

/** Modal image viewer: focus-trapped, Esc to close, ←/→ to navigate, swipe on touch. */
export function Lightbox({ images, index, onClose, onIndex, label = 'Image viewer' }) {
  const dialog = useRef(null);
  const closeBtn = useRef(null);
  const touch = useRef(null);
  const [mounted, setMounted] = useState(false);
  const img = images[index];
  const go = useCallback((d) => onIndex((index + d + images.length) % images.length), [index, images.length, onIndex]);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'Tab') {
        const f = dialog.current?.querySelectorAll('button');
        if (!f?.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [go, onClose]);

  if (!mounted || !img) return null;
  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[100] flex flex-col bg-night/95 backdrop-blur-sm"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => { if (touch.current == null) return; const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <div className="flex items-center justify-between px-4 py-3 text-white/80 sm:px-6">
        <p className="text-sm tabular-nums" aria-live="polite">{index + 1} / {images.length}</p>
        <button ref={closeBtn} type="button" onClick={onClose} className="grid h-12 w-12 place-items-center rounded-full hover:bg-white/10" aria-label="Close image viewer"><Icon name="close" size={26} /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6 sm:px-20">
        <img key={img.src} src={mediaUrl(img, 1920)} srcSet={srcSet(img)} sizes="100vw" alt={img.alt || ''} width={img.width} height={img.height} className="max-h-full max-w-full animate-fade-up object-contain shadow-2xl" />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous image" className="absolute top-1/2 left-2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white hover:text-ink sm:left-6"><Icon name="chevron-left" size={26} /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next image" className="absolute top-1/2 right-2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white hover:text-ink sm:right-6"><Icon name="chevron-right" size={26} /></button>
          </>
        )}
      </div>
      {img.alt && <p className="px-6 pb-5 text-center text-sm text-white/70">{img.alt}</p>}
    </div>,
    document.body,
  );
}

/** Grid of thumbnails that opens the lightbox. `layout`: masonry | grid */
export function GalleryGrid({ images, layout = 'grid', label = 'Gallery', columns = 3 }) {
  const [open, setOpen] = useState(-1);
  if (!images?.length) return null;
  const masonry = layout === 'masonry';
  return (
    <>
      <ul className={masonry ? cn('columns-1 gap-4 sm:columns-2 [&>li]:mb-4', { 2: '', 3: 'lg:columns-3', 4: 'lg:columns-4' }[columns]) : cn('grid grid-cols-2 gap-3 sm:gap-4', { 2: '', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' }[columns])}>
        {images.map((m, i) => (
          <li key={m.id + i} className="break-inside-avoid">
            <button type="button" onClick={() => setOpen(i)} className="img-zoom group relative block w-full overflow-hidden rounded-xl text-left" aria-label={`Open image ${i + 1}: ${m.alt || label}`}>
              <div className={masonry ? '' : 'relative aspect-[4/3]'}>
                <img src={mediaUrl(m, 800)} srcSet={srcSet(m, [320, 480, 640, 960, 1280])} sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" alt={m.alt || ''} width={m.width} height={m.height} loading="lazy" decoding="async"
                  className={masonry ? 'h-auto w-full' : 'absolute inset-0 h-full w-full object-cover'} style={{ backgroundColor: m.dominantColor }} />
              </div>
              <span className="pointer-events-none absolute inset-0 grid place-items-center bg-night/0 text-white opacity-0 transition group-hover:bg-night/30 group-hover:opacity-100 group-focus-visible:opacity-100"><Icon name="expand" size={28} /></span>
            </button>
          </li>
        ))}
      </ul>
      {open >= 0 && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(-1)} label={label} />}
    </>
  );
}
