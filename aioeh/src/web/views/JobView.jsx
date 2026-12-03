'use client';
import { jobsApi, formsApi } from '@/web/lib/api/services.js';
import { Breadcrumbs } from '@/web/components/ui/Breadcrumbs.jsx';
import { RichText } from '@/web/components/ui/RichText.jsx';
import { DynamicForm } from '@/web/components/forms/DynamicForm.jsx';
import { Alert } from '@/web/components/ui/States.jsx';




export default function JobView({ data: loaderData }) {
  const { job: j, form } = loaderData;
  return (
    <>
      <header className="bg-ivory">
        <div className="container-x pt-10 pb-12 lg:pt-14">
          <Breadcrumbs items={j.breadcrumbs} className="mb-8" />
          <p className="eyebrow">Careers · {j.location} · {j.type}</p>
          <h1 className="text-h1 mt-4">{j.title}</h1>
        </div>
      </header>
      <div className="container-x grid gap-12 py-14 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-7">
          <Alert tone="info" className="mb-8">This vacancy was carried over from our previous website. Please contact us to confirm it is still open.</Alert>
          <RichText html={j.html} />
        </div>
        <aside className="lg:col-span-5" aria-labelledby="apply-title">
          <div className="rounded-3xl bg-white p-7 shadow-card sm:p-8 lg:sticky lg:top-32">
            <h2 id="apply-title" className="text-h3">Apply for this role</h2>
            <p className="mt-2 mb-6 text-sm text-muted">Or send your CV to <a className="font-semibold text-brand-700" href="mailto:info@allinoneeventhire.ie">info@allinoneeventhire.ie</a>.</p>
            <DynamicForm form={form} initialValues={{ role: j.title }} />
          </div>
        </aside>
      </div>
    </>
  );
}
