import { getRoot, loadCmsPage, orNotFound, readProps } from '@/web/lib/server-data.js';
import { seo } from '@/web/lib/next-seo.js';
import { JsonLd } from '@/web/components/JsonLd.jsx';
import { jobsApi, formsApi } from '@/web/lib/api/server.js';
import { breadcrumbLd } from '@/web/lib/seo.js';
import View from '@/web/views/JobView.jsx';

export const dynamic = 'force-dynamic';

async function load(props) {
  const { params, searchParams, preview } = await readProps(props);
  const [job, form] = await Promise.all([orNotFound(jobsApi.get(params.slug)), formsApi.get('careers')]);
  return { job, form };
}

function meta(root, d) {
  const { siteUrl } = root;
  const j = d.job;
  // JobPosting markup intentionally omitted until the client confirms these 2019 roles are open (PENDING-APPROVALS B8)
  return seo(root, { seo: j.seo, title: `${j.title} — Careers`, description: j.summary, path: j.href, jsonLd: [breadcrumbLd(j.breadcrumbs, siteUrl)] });
}

export async function generateMetadata(props) { return meta(await getRoot(), await load(props)).metadata; }

export default async function Page(props) {
  const [root, d] = await Promise.all([getRoot(), load(props)]);
  return <><View data={d} /><JsonLd items={meta(root, d).jsonLd} /></>;
}
