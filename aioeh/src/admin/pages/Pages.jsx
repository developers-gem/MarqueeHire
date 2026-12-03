'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@/admin/lib/nav.jsx';
import { Plus, Search, Copy, Trash2, ExternalLink, PenLine } from 'lucide-react';
import { api, apiError, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { SITE } from '../components/layout/AdminLayout.jsx';
import { PageTitle, Spinner, StatusBadge, Modal, ErrorBox, formatDate, useConfirm, useToast, EmptyState } from '../components/ui/index.jsx';
import { slugify } from '../components/schema/SchemaForm.jsx';

export default function Pages() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', path: '/', template: 'standard', starter: 'header' });
  const [err, setErr] = useState(null);
  const { data, isLoading } = useQuery({ queryKey: ['pages', q, status], queryFn: () => api.get('/pages', { params: { q: q || undefined, status: status || undefined } }).then(unwrap) });
  const create = useMutation({
    mutationFn: () => api.post('/pages', {
      title: form.title, path: form.path, template: form.template,
      blocks: form.starter === 'header' ? [{ id: `s-${Date.now().toString(36)}`, type: 'pageHeader', data: { heading: form.title, ctas: [] } }] : [],
      seo: {},
    }).then(unwrap),
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ['pages'] }); nav(`/pages/${p.id}`); },
    onError: (e) => setErr(apiError(e)),
  });
  const act = async (fn, msg) => { try { await fn(); qc.invalidateQueries({ queryKey: ['pages'] }); toast(msg); } catch (e) { toast(apiError(e).message, 'error'); } };
  return (
    <>
      <PageTitle title="Pages" subtitle="Build pages from sections. Changes stay in draft until you publish." actions={can('pages.write') && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New page</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search pages…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search pages" /></div>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="unpublished">Unpublished</option></select>
      </div>
      {isLoading ? <Spinner /> : !data?.length ? <EmptyState title="No pages found" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Page</th><th className="table-th">Status</th><th className="table-th">Sections</th><th className="table-th">Updated</th><th className="table-th"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="table-td"><Link to={`/pages/${p.id}`} className="font-semibold text-ink hover:text-brand-700">{p.title}</Link><p className="font-mono text-xs text-slate-500">{p.path}{p.livePath && p.livePath !== p.path && <span className="text-amber-700"> (live at {p.livePath})</span>}</p></td>
                  <td className="table-td"><div className="flex flex-wrap gap-1"><StatusBadge status={p.status} />{p.dirty && p.status === 'published' && <span className="badge bg-amber-50 text-amber-700">unpublished changes</span>}{p.system && <span className="badge bg-slate-100 text-slate-500">core</span>}</div></td>
                  <td className="table-td">{p.sections}</td>
                  <td className="table-td text-slate-500">{formatDate(p.updatedAt, true)}</td>
                  <td className="table-td"><div className="flex justify-end gap-1">
                    <Link to={`/pages/${p.id}`} className="btn btn-ghost btn-icon" aria-label={`Edit ${p.title}`}><PenLine size={15} /></Link>
                    {p.status === 'published' && <a href={`${SITE}${p.livePath || p.path}`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-icon" aria-label={`View ${p.title} on the website`}><ExternalLink size={15} /></a>}
                    {can('pages.write') && <button type="button" className="btn btn-ghost btn-icon" aria-label={`Duplicate ${p.title}`} onClick={() => act(() => api.post(`/pages/${p.id}/duplicate`), 'Page duplicated as a draft')}><Copy size={15} /></button>}
                    {can('pages.delete') && !p.system && <button type="button" className="btn btn-ghost btn-icon text-red-600" aria-label={`Delete ${p.title}`} onClick={async () => (await confirm({ title: `Delete “${p.title}”?`, message: 'The page and its history will be removed. Consider unpublishing instead.', danger: true, confirmLabel: 'Delete page' })) && act(() => api.delete(`/pages/${p.id}`), 'Page deleted')}><Trash2 size={15} /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="New page" size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setCreating(false)}>Cancel</button><button type="button" className="btn btn-primary" disabled={create.isPending} onClick={() => create.mutate()}>Create draft</button></>}>
        <ErrorBox error={err && !Object.keys(err.fields).length ? err : null} />
        <div className="space-y-3">
          <div><label className="label" htmlFor="np-title">Title</label><input id="np-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value, path: form.path === '/' || form.path === `/${slugify(form.title)}/` ? `/${slugify(e.target.value)}/` : form.path })} />{err?.fields.title && <p className="error">{err.fields.title}</p>}</div>
          <div><label className="label" htmlFor="np-path">URL</label><input id="np-path" className="input font-mono" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} />{err?.fields.path && <p className="error">{err.fields.path}</p>}<p className="help">e.g. /marquee-hire/christmas-parties/</p></div>
          <div><label className="label" htmlFor="np-tpl">Template</label><select id="np-tpl" className="input" value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })}><option value="standard">Standard</option><option value="landing">Landing (service page)</option><option value="legal">Legal</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.starter === 'header'} onChange={(e) => setForm({ ...form, starter: e.target.checked ? 'header' : 'none' })} /> Start with a page header section</label>
        </div>
      </Modal>
    </>
  );
}
