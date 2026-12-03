// 404 page (status 404) for every unknown URL on the website. Each miss is counted for CMS → SEO → 404 monitor.
import { headers } from 'next/headers';
import { NotFoundView } from '@/web/views/ErrorViews.jsx';
import { record404 } from '@/server/services/traffic.js';

export const metadata = { title: 'Page not found | All in One Event Hire', robots: 'noindex' };

const IGNORE = /\.(php|asp|aspx|env|git|sql|bak|ini|cgi)(\/|$)|^\/(wp-admin|wp-login|xmlrpc|cgi-bin|\.well-known)\b|^\/(api|media|_next)\//i;

export default async function NotFound() {
  const h = await headers();
  const path = h.get('x-pathname');
  if (path && !IGNORE.test(path)) record404({ path, referrer: h.get('referer'), ua: h.get('user-agent') });
  return <NotFoundView />;
}
