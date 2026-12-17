// Root layout for the public website. The CMS has its own layout under /admin (route group (cms)).
import '@/web/app.css';
import { headers } from 'next/headers';
import { getRoot, getOverlayPaths } from '@/web/lib/server-data.js';
import { Shell } from '@/web/components/layout/Shell.jsx';

export const dynamic = 'force-dynamic'; // CSP nonce is per request
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#3b0083' };

export async function generateMetadata() {
  const { bootstrap, siteUrl } = await getRoot();
  const v = bootstrap.seoDefaults?.verification || {};
  return {
    metadataBase: new URL(siteUrl),
    icons: { icon: [{ url: '/media/brand/favicon.svg', type: 'image/svg+xml' }] },
    formatDetection: { telephone: false },
    verification: { google: v.google || undefined, other: v.bing ? { 'msvalidate.01': v.bing } : undefined },
  };
}

// Google Consent Mode v2 defaults (denied) before any tag can load
const CONSENT_DEFAULTS = "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',wait_for_update:500});";

export default async function RootLayout({ children }) {
  const h = await headers();
  const nonce = h.get('x-nonce') || undefined;
  const [{ bootstrap, siteUrl }, overlayPaths] = await Promise.all([getRoot(), getOverlayPaths()]);
  return (
    <html lang="en-IE" className="scroll-smooth">
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: CONSENT_DEFAULTS }} />
        <script async nonce={nonce} src="https://www.googletagmanager.com/gtag/js?id=G-Z8MSCC30V0" />
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', 'G-Z8MSCC30V0');`,
          }}
        />
      </head>
      <body>
        <Shell boot={bootstrap} siteUrl={siteUrl} overlayPaths={overlayPaths}>{children}</Shell>
      </body>
    </html>
  );
}
