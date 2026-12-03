'use client';
/** Site chrome shared by every page: providers, announcement, header, footer, mobile CTA, basket toast, cookie consent. */
import { SiteContext, SiteUrlContext } from '@/web/hooks/site.js';
import { BasketProvider } from '@/web/hooks/basket.jsx';
import { AnnouncementBar } from './AnnouncementBar.jsx';
import { Header, UtilityBar } from './Header.jsx';
import { Footer } from './Footer.jsx';
import { CookieConsent } from './CookieConsent.jsx';
import { StickyMobileCta } from './StickyMobileCta.jsx';
import { BasketToast } from './BasketToast.jsx';

export function Shell({ boot, siteUrl, overlayPaths, children }) {
  return (
    <SiteContext.Provider value={boot}>
      <SiteUrlContext.Provider value={siteUrl}>
        <BasketProvider>
          <a href="#main" className="sr-only z-[100] rounded-full bg-white px-5 py-3 font-semibold text-ink shadow-lift focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
          <AnnouncementBar announcement={boot.announcement} />
          <UtilityBar site={boot.site} header={boot.header} />
          <Header boot={boot} overlayPaths={overlayPaths} />
          <main id="main" tabIndex={-1} className="outline-none">{children}</main>
          <Footer boot={boot} />
          <div className="h-14 md:hidden" aria-hidden="true" />
          <StickyMobileCta site={boot.site} cta={boot.header.cta} />
          <BasketToast />
          <CookieConsent consent={boot.consent} tracking={boot.tracking} />
        </BasketProvider>
      </SiteUrlContext.Provider>
    </SiteContext.Provider>
  );
}
