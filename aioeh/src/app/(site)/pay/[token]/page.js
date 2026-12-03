import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { paymentsApi } from '@/web/lib/api/server.js';
import View from '@/web/views/PayRequestView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  try {
    return { request: await paymentsApi.request(params.token), token: params.token };
  } catch (e) {
    return { request: null, token: params.token, error: e?.response?.status === 404 ? 'not_found' : 'error' };
  }
}

function meta(root, d) {
  const { siteUrl } = root;
  return seo(root, { title: 'Secure payment', path: '/pay/', noindex: true });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
