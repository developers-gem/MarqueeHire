'use client';
import Link from 'next/link';
import { Icon } from '../ui/Icon.jsx';

export function Footer({ boot }) {
  const { site, footer, menus } = boot;
  const year = new Date().getFullYear();
  return (
    <footer className="bg-night text-white/70" aria-labelledby="footer-heading">
      <h2 id="footer-heading" className="sr-only">Site footer</h2>
      <div className="container-x grid gap-12 py-16 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-4">
          <Link href="/" className="inline-flex items-center gap-3" aria-label={`${site.name} — home`}>
            <img src={site.logo.src} alt="" width="160" height="160" className="w-16" loading="lazy" />
            <span className="text-lg leading-tight font-bold text-white">{site.name}</span>
          </Link>
          <p className="mt-6 max-w-sm text-[0.95rem]">{footer.blurb}</p>
          <address className="mt-6 space-y-3 text-[0.95rem] not-italic">
            <p className="flex gap-3"><Icon name="pin" size={18} className="mt-1 shrink-0 text-gold-300" /><span>{site.address.lines.join(', ')}</span></p>
            <p><a href={site.phone.href} className="flex items-center gap-3 hover:text-white"><Icon name="phone" size={18} className="text-gold-300" />{site.phone.display}</a></p>
            <p><a href={`mailto:${site.email}`} className="flex items-center gap-3 hover:text-white"><Icon name="mail" size={18} className="text-gold-300" />{site.email}</a></p>
          </address>
          <ul className="mt-6 flex gap-2" aria-label="Social media">
            {site.social.map((s) => (
              <li key={s.network}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="grid h-11 w-11 place-items-center rounded-full border border-white/15 transition hover:border-gold-300 hover:text-gold-300" aria-label={`${s.label} (opens in a new tab)`}>
                  <Icon name={s.network} size={19} />
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-4 lg:col-span-8">
          {menus.footer.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="mb-4 text-xs font-semibold tracking-[0.16em] text-gold-300 uppercase">{col.title}</p>
              <ul className="space-y-2.5 text-[0.95rem]">
                {col.items.map((l) => (
                  <li key={l.href}><Link href={l.href} className="transition hover:text-white">{l.label}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
          <div className="col-span-2 grid gap-4 border-t border-white/10 pt-8 sm:col-span-4 sm:grid-cols-2">
            {footer.awards.map((a) => (
              <div key={a.detail} className="flex items-center gap-4 rounded-2xl border border-white/10 p-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gold-400/15 text-gold-300"><Icon name="award" size={24} /></span>
                <p className="text-sm"><span className="block font-bold text-white">{a.title}</span>{a.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col gap-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{footer.legal.replace('{year}', year)}</p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {menus.legal.map((l) => <li key={l.href}><Link href={l.href} className="hover:text-white">{l.label}</Link></li>)}
            <li><button type="button" className="hover:text-white" onClick={() => window.dispatchEvent(new Event('aio:open-consent'))}>Cookie settings</button></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
