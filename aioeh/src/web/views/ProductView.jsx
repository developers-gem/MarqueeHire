'use client';
import { useState } from 'react';
import Link from 'next/link';
import { catalogueApi } from '@/web/lib/api/services.js';
import { PreviewBanner } from '@/web/components/layout/PreviewBanner.jsx';
import { mediaUrl } from '@/web/lib/media.js';
import { Breadcrumbs } from '@/web/components/ui/Breadcrumbs.jsx';
import { Img } from '@/web/components/ui/Img.jsx';
import { Icon } from '@/web/components/ui/Icon.jsx';
import { Price } from '@/web/components/ui/Price.jsx';
import { RichText } from '@/web/components/ui/RichText.jsx';
import { AddToBasket, ProductCard, AvailabilityBadge } from '@/web/components/catalogue/Cards.jsx';
import { Lightbox } from '@/web/components/ui/Lightbox.jsx';
import { cn } from '@/web/lib/format.js';






export default function ProductView({ data: loaderData }) {
  const { product: p, breadcrumbs, preview } = loaderData;
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(-1);
  const isPkg = p.kind === 'package';
  const images = p.images.length ? p.images : [p.image].filter(Boolean);

  return (
    <>
      {preview && <PreviewBanner page={{ title: p.name, status: p.status }} />}
      <div className="border-b border-line bg-ivory">
        <div className="container-x py-4"><Breadcrumbs items={breadcrumbs} /></div>
      </div>
      <section className="section-tight bg-white">
        <div className="container-x grid gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-6">
            <button type="button" onClick={() => images.length && setZoom(active)} className="group relative block w-full overflow-hidden rounded-3xl bg-ivory" aria-label="Enlarge image">
              <Img media={images[active]} priority sizes="(min-width:1024px) 50vw, 100vw" className="aspect-square" contain={!isPkg} />
              <span className="absolute right-4 bottom-4 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-ink shadow-card transition group-hover:scale-110"><Icon name="expand" size={18} /></span>
            </button>
            {images.length > 1 && (
              <ul className="mt-4 grid grid-cols-5 gap-3">
                {images.map((m, i) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => setActive(i)} aria-label={`Show image ${i + 1}`} aria-current={i === active ? 'true' : undefined} className={cn('block w-full overflow-hidden rounded-xl ring-2 transition', i === active ? 'ring-brand-700' : 'ring-transparent hover:ring-line')}>
                      <Img media={m} sizes="120px" className="aspect-square" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="lg:col-span-6">
            {p.category && <Link href={`/product-hire/${p.category.slug}/`} className="eyebrow hover:underline">{p.category.name}</Link>}
            <h1 className="text-h1 mt-3">{p.name}</h1>
            <div className="mt-6 flex flex-wrap items-center gap-2"><AvailabilityBadge p={p} />{p.sku && <span className="text-xs text-muted">SKU {p.sku}</span>}</div>
            <Price exVat={p.priceExVatCents} incVat={p.priceIncVatCents} onRequest={p.mode !== 'order'} size="lg" className="mt-3" />
            {p.mode === 'order' && <p className="mt-1 text-sm text-muted">Price {p.pricingUnitLabel}{p.pricingUnit === 'day' ? '' : ` for a standard ${Math.round((p.rentalPeriodHours || 72) / 24)}-day hire`}{p.caseSize > 1 ? ` · supplied in cases of ${p.caseSize}` : ''} · VAT at {p.vatRate ?? 23}% added at checkout</p>}
            {p.availabilityNote && <p className="mt-2 text-sm font-semibold text-gold-700">{p.availabilityNote}</p>}
            {p.highlights.length > 0 && (
              <ul className="mt-8 space-y-2.5">
                {p.highlights.map((h) => <li key={h} className="flex gap-3 text-ink"><Icon name="check" size={20} className="mt-0.5 shrink-0 text-gold-500" />{h}</li>)}
              </ul>
            )}
            <div className="mt-8 border-t border-line pt-8"><AddToBasket product={p} /></div>
            <ul className="mt-8 grid gap-3 rounded-2xl bg-ivory p-6 text-sm sm:grid-cols-2">
              <li className="flex gap-3"><Icon name="pin" size={18} className="shrink-0 text-gold-600" /> Collect from Clonard, Wexford</li>
              <li className="flex gap-3"><Icon name="truck" size={18} className="shrink-0 text-gold-600" /> Delivery available on request</li>
              <li className="flex gap-3"><Icon name="calendar" size={18} className="shrink-0 text-gold-600" /> 48 hours’ notice required</li>
              <li className="flex gap-3"><Icon name="sparkle" size={18} className="shrink-0 text-gold-600" /> Return rinsed — we do the washing</li>
            </ul>
            {isPkg && p.components.length > 0 && (
              <div className="mt-10">
                <h2 className="text-h3">What’s included</h2>
                <ul className="mt-5 divide-y divide-line rounded-2xl border border-line">
                  {p.components.map((c) => {
                    const m = /^(\d+)\s*x\s*(.*)$/i.exec(c);
                    return (
                      <li key={c} className="flex items-center gap-4 px-5 py-3">
                        <span className="grid h-9 min-w-9 place-items-center rounded-full bg-brand-50 px-2 text-sm font-bold text-brand-700">{m ? `${m[1]}×` : '✓'}</span>
                        <span className="text-ink">{m ? m[2] : c}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {p.specifications?.length > 0 && (
              <div className="mt-10">
                <h2 className="text-h3">Specifications</h2>
                <dl className="mt-4 divide-y divide-line rounded-2xl border border-line">
                  {p.specifications.map((sp) => <div key={sp.label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 px-5 py-3 text-[0.95rem]"><dt className="font-semibold text-ink">{sp.label}</dt><dd className="text-muted">{sp.value}</dd></div>)}
                </dl>
              </div>
            )}
            {p.description && (
              <div className="mt-10">
                <h2 className="text-h3">Details</h2>
                <RichText html={p.description} className="mt-4 text-[0.98rem]" />
              </div>
            )}
            <details className="group mt-8 rounded-2xl border border-line p-6">
              <summary className="flex cursor-pointer list-none items-center justify-between font-bold text-ink">Hire terms <Icon name="chevron-down" className="transition group-open:rotate-180" /></summary>
              <ul className="mt-4 space-y-2 text-sm">{p.terms.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" />{t}</li>)}</ul>
              <Link href="/terms-conditions/" className="link-arrow mt-4 text-sm">Full terms &amp; conditions <Icon name="arrow" size={14} /></Link>
            </details>
          </div>
        </div>
      </section>
      {p.related.length > 0 && (
        <section className="section bg-ivory" aria-labelledby="related-title">
          <div className="container-x">
            <h2 id="related-title" className="text-h2 mb-10">You may also need</h2>
            <ul className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">{p.related.map((r) => <li key={r.id}><ProductCard p={r} /></li>)}</ul>
          </div>
        </section>
      )}
      {zoom >= 0 && <Lightbox images={images} index={zoom} onIndex={setZoom} onClose={() => setZoom(-1)} label={p.name} />}
    </>
  );
}
