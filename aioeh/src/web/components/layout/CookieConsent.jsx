'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

const KEY = 'aio_consent_v1';
const DEFAULT = { necessary: true, preferences: false, statistics: false, marketing: false };

export function readConsent() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}

/** Loads GTM only after statistics/marketing consent; Google Consent Mode v2 defaults to denied. */
function applyConsent(c, tracking) {
  window.dispatchEvent(new CustomEvent('aio:consent', { detail: c }));
  window.dataLayer = window.dataLayer || [];
  const gtag = (...a) => window.dataLayer.push(a);
  gtag('consent', 'update', {
    analytics_storage: c.statistics ? 'granted' : 'denied',
    ad_storage: c.marketing ? 'granted' : 'denied',
    ad_user_data: c.marketing ? 'granted' : 'denied',
    ad_personalization: c.marketing ? 'granted' : 'denied',
  });
  if ((c.statistics || c.marketing) && tracking?.gtmId && !window.__gtmLoaded) {
    window.__gtmLoaded = true;
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tracking.gtmId)}`;
    document.head.appendChild(s);
  }
}

export function CookieConsent({ consent, tracking }) {
  const [visible, setVisible] = useState(false);
  const [custom, setCustom] = useState(false);
  const [choice, setChoice] = useState(DEFAULT);

  useEffect(() => {
    const saved = readConsent();
    if (saved) applyConsent(saved, tracking);
    else setVisible(true);
    const reopen = () => { setChoice(readConsent() || DEFAULT); setCustom(true); setVisible(true); };
    window.addEventListener('aio:open-consent', reopen);
    return () => window.removeEventListener('aio:open-consent', reopen);
  }, [tracking]);

  const save = (c) => {
    const rec = { ...c, necessary: true, at: new Date().toISOString(), version: 1 };
    try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch { /* ignore */ }
    applyConsent(rec, tracking);
    setVisible(false);
  };
  if (!visible) return null;
  const cats = [
    ['preferences', 'Preferences', 'Remember choices such as dismissed notices and embedded maps.'],
    ['statistics', 'Statistics', 'Anonymous analytics that help us improve the website.'],
    ['marketing', 'Marketing', 'Measure our advertising and show relevant ads.'],
  ];
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="consent-title" className="fixed inset-x-3 bottom-3 z-[70] max-w-lg rounded-2xl bg-white p-6 text-sm shadow-lift ring-1 ring-black/5 sm:left-6 sm:bottom-6">
      <h2 id="consent-title" className="text-lg font-bold">{consent?.title}</h2>
      <p className="mt-2 text-muted">{consent?.text} <Link href={consent?.policyHref || '/cookie-policy/'} className="font-semibold text-brand-700 underline underline-offset-2">Cookie policy</Link></p>
      {custom && (
        <fieldset className="mt-4 space-y-3">
          <legend className="sr-only">Cookie categories</legend>
          <label className="flex gap-3 opacity-70"><input type="checkbox" checked disabled className="mt-1 h-4 w-4 accent-brand-700" /><span><strong className="text-ink">Necessary</strong> — always on, required for the site to work.</span></label>
          {cats.map(([k, label, text]) => (
            <label key={k} className="flex cursor-pointer gap-3">
              <input type="checkbox" checked={choice[k]} onChange={(e) => setChoice({ ...choice, [k]: e.target.checked })} className="mt-1 h-4 w-4 accent-brand-700" />
              <span><strong className="text-ink">{label}</strong> — {text}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => save({ preferences: true, statistics: true, marketing: true })}>Accept all</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => save(DEFAULT)}>Reject all</button>
        {custom ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => save(choice)}>Save choices</button>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCustom(true)}>Customise</button>
        )}
      </div>
    </div>
  );
}
