// Personal pages: content loads in the browser from the API (basket cookie / order token); never cached or indexed.
import { getRoot } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import View from '@/web/views/PayConfirmationView.jsx';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return seo(await getRoot(), { title: 'Payment status', path: '/pay-online/confirmation/', noindex: true }).metadata;
}

export default function Page() {
  return <View data={{}} />;
}
