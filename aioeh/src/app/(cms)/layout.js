// Root layout for the CMS (/admin). Separate from the website: own styles, no site header/footer, never indexed.
import '@/admin/styles.css';
import { AdminProviders } from '@/admin/providers.jsx';

export const metadata = { title: 'CMS | All in One Event Hire', robots: { index: false, follow: false }, icons: { icon: [{ url: '/media/brand/favicon.svg', type: 'image/svg+xml' }] } };
export const viewport = { width: 'device-width', initialScale: 1 };
// rendered per request: session-specific screens, and the CSP nonce must be fresh on every response
export const dynamic = 'force-dynamic';

export default function CmsRootLayout({ children }) {
  return (
    <html lang="en-IE">
      <body>
        <AdminProviders>{children}</AdminProviders>
      </body>
    </html>
  );
}
