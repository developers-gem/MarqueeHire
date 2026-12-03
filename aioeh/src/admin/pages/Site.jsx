'use client';
import { useEffect, useState } from 'react';
import { Link, useParams } from '@/admin/lib/nav.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Plus, Trash2, ArrowUp, ArrowDown, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { api, apiError, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useSchemas } from '../lib/schemas.js';
import { MediaLibrary } from '../components/media/MediaLibrary.jsx';
import { SchemaForm } from '../components/schema/SchemaForm.jsx';
import { PageTitle, Spinner, ErrorBox, useToast, Tabs, StatusBadge, cn } from '../components/ui/index.jsx';

export function MediaPage() {
  return (<><PageTitle title="Media library" subtitle="Upload, organise and reuse images, videos and documents. Images are optimised automatically and delivered responsively." /><MediaLibrary /></>);
}

// ---------------------------------------------------------------- navigation menus
const move = (arr, i, d) => { const a = [...arr]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a; };
function LinkRow({ item, onChange, onRemove, onMove, first, last, describe }) {
  return (
    <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
      <label className="text-xs">Label<input className="input mt-1" value={item.label || ''} onChange={(e) => onChange({ ...item, label: e.target.value })} /></label>
      <label className="text-xs">Link<input className="input mt-1 font-mono" value={item.href || ''} onChange={(e) => onChange({ ...item, href: e.target.value })} /></label>
      <div className="flex gap-1">
        <button type="button" className="btn btn-ghost btn-icon" disabled={first} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp size={14} /></button>
        <button type="button" className="btn btn-ghost btn-icon" disabled={last} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown size={14} /></button>
        <button type="button" className="btn btn-ghost btn-icon text-red-600" onClick={onRemove} aria-label="Remove link"><Trash2 size={14} /></button>
      </div>
      {describe && <label className="text-xs sm:col-span-2">Description<input className="input mt-1" value={item.description || ''} onChange={(e) => onChange({ ...item, description: e.target.value })} /></label>}
    </div>
  );
}
function LinkList({ items, onChange, describe }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => <LinkRow key={i} item={it} describe={describe} first={i === 0} last={i === items.length - 1} onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} onRemove={() => onChange(items.filter((_, j) => j !== i))} onMove={(d) => onChange(move(items, i, d))} />)}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange([...items, { label: '', href: '/' }])}><Plus size={14} /> Add link</button>
    </div>
  );
}

export function Menus() {
  const { can } = useAuth();
  const toast = useToast();
  const { data, isLoading, refetch } = useQuery({ queryKey: ['menus'], queryFn: () => api.get('/menus').then(unwrap) });
  const [tab, setTab] = useState('header');
  const [menus, setMenus] = useState(null);
  const [openItem, setOpenItem] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { if (data) setMenus(structuredClone(data)); }, [data]);
  if (isLoading || !menus) return <Spinner />;
  const save = async () => {
    try { await api.put(`/menus/${tab}`, { items: menus[tab] }); setErr(null); toast('Menu saved — live on the website'); refetch(); } catch (e) { setErr(apiError(e)); toast('Menu not saved', 'error'); }
  };
  const set = (items) => setMenus({ ...menus, [tab]: items });
  const items = menus[tab] || [];
  return (
    <>
      <PageTitle title="Navigation" subtitle="Header mega-menu, footer columns and legal links." actions={can('menus.write') && <button type="button" className="btn btn-primary" onClick={save}><Save size={15} /> Save {tab} menu</button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'header', label: 'Header' }, { value: 'footer', label: 'Footer columns' }, { value: 'legal', label: 'Legal links' }]} />
      <div className="mt-4">{err && <ErrorBox error={err} />}</div>
      <fieldset disabled={!can('menus.write')} className="mt-2 space-y-3">
        {tab === 'legal' && <div className="card p-4"><LinkList items={items} onChange={set} /></div>}
        {tab === 'footer' && items.map((col, i) => (
          <div key={i} className="card p-4">
            <div className="mb-3 flex items-end gap-2"><label className="flex-1 text-xs">Column title<input className="input mt-1" value={col.title} onChange={(e) => set(items.map((c, j) => (j === i ? { ...c, title: e.target.value } : c)))} /></label>
              <button type="button" className="btn btn-ghost btn-icon text-red-600" onClick={() => set(items.filter((_, j) => j !== i))} aria-label="Remove column"><Trash2 size={15} /></button></div>
            <LinkList items={col.items || []} onChange={(v) => set(items.map((c, j) => (j === i ? { ...c, items: v } : c)))} />
          </div>
        ))}
        {tab === 'footer' && <button type="button" className="btn btn-secondary" onClick={() => set([...items, { title: 'New column', items: [] }])}><Plus size={14} /> Add column</button>}
        {tab === 'header' && (
          <>
            {items.map((it, i) => (
              <div key={i} className="card">
                <div className="flex items-center gap-2 px-3 py-2">
                  <button type="button" className="flex flex-1 items-center gap-2 text-left font-semibold" onClick={() => setOpenItem(openItem === i ? null : i)} aria-expanded={openItem === i}>{openItem === i ? <ChevronDown size={16} /> : <ChevronRight size={16} />}{it.label} <span className="font-mono text-xs font-normal text-slate-500">{it.href}</span>{it.mega && <span className="badge bg-brand-50 text-brand-700">mega menu</span>}{it.children?.length > 0 && <span className="badge bg-slate-100">{it.children.length} links</span>}</button>
                  <button type="button" className="btn btn-ghost btn-icon" disabled={i === 0} onClick={() => set(move(items, i, -1))} aria-label="Move up"><ArrowUp size={14} /></button>
                  <button type="button" className="btn btn-ghost btn-icon" disabled={i === items.length - 1} onClick={() => set(move(items, i, 1))} aria-label="Move down"><ArrowDown size={14} /></button>
                  <button type="button" className="btn btn-ghost btn-icon text-red-600" onClick={() => set(items.filter((_, j) => j !== i))} aria-label="Remove item"><Trash2 size={14} /></button>
                </div>
                {openItem === i && (
                  <div className="space-y-4 border-t border-slate-100 p-4">
                    <LinkRow item={it} first last onChange={(v) => set(items.map((x, j) => (j === i ? v : x)))} onRemove={() => {}} onMove={() => {}} />
                    {it.mega ? (
                      <div className="space-y-3 rounded-lg bg-slate-50 p-3">
                        <label className="block text-xs">Intro text<textarea rows={2} className="input mt-1" value={it.mega.intro || ''} onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, mega: { ...x.mega, intro: e.target.value } } : x)))} /></label>
                        {it.mega.columns.map((c, ci) => (
                          <div key={ci} className="rounded-lg border border-slate-200 bg-white p-3">
                            <p className="mb-2 text-sm font-semibold">{c.title} {c.source === 'categories' && <span className="badge bg-slate-100 font-normal">auto: product categories ({c.slugs?.join(', ')})</span>}</p>
                            {c.source !== 'categories' && <LinkList describe items={c.items || []} onChange={(v) => set(items.map((x, j) => (j === i ? { ...x, mega: { ...x.mega, columns: x.mega.columns.map((cc, k) => (k === ci ? { ...cc, items: v } : cc)) } } : x)))} />}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div><p className="label">Dropdown links</p><LinkList items={it.children || []} onChange={(v) => set(items.map((x, j) => (j === i ? { ...x, children: v } : x)))} /></div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <button type="button" className="btn btn-secondary" onClick={() => set([...items, { label: 'New item', href: '/', children: [] }])}><Plus size={14} /> Add menu item</button>
          </>
        )}
      </fieldset>
    </>
  );
}

// ---------------------------------------------------------------- website settings
export function Settings() {
  const { group = 'site' } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const schemas = useSchemas();
  const { data, isLoading, refetch } = useQuery({ queryKey: ['settings'], queryFn: () => api.get('/settings').then(unwrap) });
  const [value, setValue] = useState(null);
  const [errors, setErrors] = useState({});
  useEffect(() => { if (data) setValue(structuredClone(data[group] || {})); setErrors({}); }, [data, group]);
  if (isLoading || schemas.isLoading || !value) return <Spinner />;
  const groups = schemas.data.settings;
  const save = async () => {
    try { await api.put(`/settings/${group}`, value); setErrors({}); toast('Settings saved — live on the website'); refetch(); } catch (e) { const x = apiError(e); setErrors(x.fields); toast(x.message, 'error'); }
  };
  return (
    <>
      <PageTitle title="Website settings" subtitle="Contact details, social links, header & footer, online orders, payments, SEO defaults and tracking." actions={can('settings.write') && <button type="button" className="btn btn-primary" onClick={save}><Save size={15} /> Save</button>} />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Settings groups" className="card self-start p-2">
          {Object.entries(groups).map(([k, g]) => <Link key={k} to={`/settings/${k}`} aria-current={k === group ? 'page' : undefined} className={cn('block rounded-lg px-3 py-2 text-sm font-medium', k === group ? 'bg-brand-50 text-brand-800' : 'hover:bg-slate-50')}>{g.label}</Link>)}
        </nav>
        <fieldset disabled={!can('settings.write')} className="card p-5">
          <h2 className="mb-4 text-lg font-bold">{groups[group]?.label}</h2>
          {groups[group] ? <SchemaForm schema={groups[group].schema} value={value} onChange={setValue} errors={errors} /> : <p>Unknown settings group.</p>}
        </fieldset>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- forms (recipients, copy, fields)
export function Forms() {
  const { can } = useAuth();
  const toast = useToast();
  const { data, isLoading, refetch } = useQuery({ queryKey: ['forms'], queryFn: () => api.get('/forms').then(unwrap) });
  const [sel, setSel] = useState(null);
  const [v, setV] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { if (data && !sel) setSel(data[0]?.key); }, [data, sel]);
  useEffect(() => { const f = data?.find((x) => x.key === sel); if (f) setV(structuredClone(f)); setErr(null); }, [sel, data]);
  if (isLoading || !v) return <Spinner />;
  const save = async () => { try { await api.put(`/forms/${sel}`, v); toast('Form saved'); refetch(); setErr(null); } catch (e) { setErr(apiError(e)); toast('Form not saved', 'error'); } };
  const setField = (si, fi, patch) => setV({ ...v, steps: v.steps.map((s, i) => (i === si ? { ...s, fields: s.fields.map((f, j) => (j === fi ? { ...f, ...patch } : f)) } : s)) });
  return (
    <>
      <PageTitle title="Forms" subtitle="Who receives enquiries, what visitors see after submitting, and field labels." actions={can('forms.write') && <button type="button" className="btn btn-primary" onClick={save}><Save size={15} /> Save form</button>} />
      <Tabs value={sel} onChange={setSel} tabs={data.map((f) => ({ value: f.key, label: f.name }))} />
      <ErrorBox error={err} />
      <fieldset disabled={!can('forms.write')} className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-5">
          <label className="block"><span className="label">Form name</span><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
          <label className="block"><span className="label">Notification recipients (comma separated)</span><input className="input" value={v.notifyEmails.join(', ')} onChange={(e) => setV({ ...v, notifyEmails: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />{err?.fields?.notifyEmails && <span className="error">{err.fields.notifyEmails}</span>}</label>
          <label className="block"><span className="label">Submit button label</span><input className="input" value={v.submitLabel} onChange={(e) => setV({ ...v, submitLabel: e.target.value })} /></label>
          <label className="block"><span className="label">Success title</span><input className="input" value={v.successTitle} onChange={(e) => setV({ ...v, successTitle: e.target.value })} /></label>
          <label className="block"><span className="label">Success message</span><textarea rows={3} className="input" value={v.successMessage} onChange={(e) => setV({ ...v, successMessage: e.target.value })} /></label>
          <label className="block"><span className="label">Keep submissions for (days)</span><input type="number" className="input" value={v.retentionDays} onChange={(e) => setV({ ...v, retentionDays: Number(e.target.value) })} /><span className="help">Submissions are deleted automatically after this period (GDPR).</span></label>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-bold">Fields</h2>
          {v.steps.map((s, si) => (
            <div key={si} className="mb-4">
              <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Step {si + 1}: {s.title}</p>
              <ul className="space-y-2">{s.fields.map((f, fi) => (
                <li key={f.name} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="flex items-center gap-2"><input className="input" aria-label={`Label for ${f.name}`} value={f.label} onChange={(e) => setField(si, fi, { label: e.target.value })} /><span className="badge bg-slate-100 shrink-0">{f.type}</span></div>
                  <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={Boolean(f.required)} disabled={f.type === 'consent'} onChange={(e) => setField(si, fi, { required: e.target.checked })} /> Required</label>
                  {f.options && <label className="mt-2 block text-xs">Options (comma separated)<input className="input mt-1" value={f.options.join(', ')} onChange={(e) => setField(si, fi, { options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></label>}
                </li>
              ))}</ul>
            </div>
          ))}
          <p className="help">Field names and types are fixed to keep enquiry data consistent; labels, options and required flags are editable.</p>
        </div>
      </fieldset>
    </>
  );
}

// ---------------------------------------------------------------- SEO: site-wide settings + page audit
export function Seo() {
  const { can } = useAuth();
  const toast = useToast();
  const schemas = useSchemas();
  const [tab, setTab] = useState('overview');
  const overview = useQuery({ queryKey: ['seo', 'overview'], queryFn: () => api.get('/seo/overview').then((r) => r.data) });
  const settings = useQuery({ queryKey: ['seo', 'settings'], queryFn: () => api.get('/seo/settings').then(unwrap) });
  const [value, setValue] = useState(null);
  const [errors, setErrors] = useState({});
  useEffect(() => { if (settings.data) setValue(structuredClone(settings.data)); }, [settings.data]);
  const save = async () => { try { await api.put('/seo/settings', value); setErrors({}); toast('SEO settings saved — live on the website'); settings.refetch(); } catch (e) { const x = apiError(e); setErrors(x.fields); toast(x.message, 'error'); } };
  return (
    <>
      <PageTitle title="SEO" subtitle="Site-wide defaults, robots.txt and verification, plus an SEO check of every page. Products, posts and other items have SEO panels in their own editors." actions={<>{can('seo.read') && <Link to="/c/redirects" className="btn btn-secondary">Manage redirects</Link>}{tab === 'settings' && can('seo.write') && <button type="button" className="btn btn-primary" onClick={save}><Save size={15} /> Save</button>}</>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Page check', count: overview.data?.meta.withIssues }, { value: 'settings', label: 'Site-wide settings' }, { value: '404', label: '404 monitor' }, { value: 'import', label: 'Import / export redirects' }]} />
      <div className="mt-4">
        {tab === 'overview' && (overview.isLoading ? <Spinner /> : (
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Page</th><th className="table-th">SEO title</th><th className="table-th">Indexing</th><th className="table-th">Checks</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{overview.data.data.map((p) => (
                <tr key={p.id}>
                  <td className="table-td"><Link to={`/pages/${p.id}`} className="font-semibold hover:text-brand-700">{p.title}</Link><p className="font-mono text-xs text-slate-500">{p.path}</p></td>
                  <td className="table-td max-w-md"><p className="truncate">{p.seoTitle || '—'}</p><p className="truncate text-xs text-slate-500">{p.description || 'No description'}</p></td>
                  <td className="table-td">{p.noindex ? <StatusBadge status="unpublished" label="noindex" /> : <StatusBadge status="published" label="index" />}</td>
                  <td className="table-td">{p.issues.length ? <ul className="space-y-0.5 text-xs text-amber-700">{p.issues.map((i) => <li key={i} className="flex items-center gap-1"><AlertTriangle size={12} />{i}</li>)}</ul> : <span className="text-xs text-emerald-700">✓ All good</span>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        ))}
        {tab === '404' && <NotFoundMonitor />}
        {tab === 'import' && <RedirectImport />}
        {tab === 'settings' && (!value || schemas.isLoading ? <Spinner /> : <fieldset disabled={!can('seo.write')} className="card p-5"><SchemaForm schema={schemas.data.seo} value={value} onChange={setValue} errors={errors} /></fieldset>)}
      </div>
    </>
  );
}

/** 404 monitor: URLs visitors/crawlers asked for that matched nothing — fix the important ones with a 301. */
function NotFoundMonitor() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [showIgnored, setShowIgnored] = useState(false);
  const [targets, setTargets] = useState({});
  const list = useQuery({ queryKey: ['seo', '404', q, showIgnored], queryFn: () => api.get('/seo/not-found', { params: { q: q || undefined, showIgnored: String(showIgnored), limit: 100 } }).then((r) => r.data) });
  const createRedirect = async (row) => {
    const to = (targets[row.id] || '').trim();
    try {
      await api.post('/redirects', { from: row.path, to: to || undefined, code: to ? 301 : 410, match: 'exact', active: true, note: `From 404 monitor (${row.hits} hits)` });
      toast(to ? `301 redirect created: ${row.path} → ${to}` : `${row.path} marked 410 Gone`);
      list.refetch();
    } catch (e) { toast(apiError(e).message, 'error'); }
  };
  const ignore = async (row) => { await api.patch(`/seo/not-found/${row.id}`, { ignored: !row.ignored }); list.refetch(); };
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Every page request on the website that found nothing is counted here (updated every minute). Redirect URLs that had rankings, backlinks or real visitors to the closest matching page. Don't send everything to the homepage — Google treats that as a soft 404. Leave a destination empty to mark a URL <b>410 Gone</b>.</p>
      <div className="flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Filter URLs…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter 404 URLs" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showIgnored} onChange={(e) => setShowIgnored(e.target.checked)} /> Show ignored</label>
      </div>
      {list.isLoading ? <Spinner /> : list.error ? <ErrorBox error={list.error} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">URL</th><th className="table-th">Hits</th><th className="table-th">Last seen</th><th className="table-th">Fix</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.data.items.length === 0 && <tr><td className="table-td text-slate-500" colSpan={4}>No 404s recorded.</td></tr>}
              {list.data.items.map((r) => (
                <tr key={r.id} className={r.ignored ? 'opacity-50' : ''}>
                  <td className="table-td"><p className="font-mono text-xs">{r.path}</p>{r.referrers.length > 0 && <p className="truncate text-xs text-slate-500">Linked from: {r.referrers.join(', ')}</p>}</td>
                  <td className="table-td text-sm">{r.hits}{r.bots ? <span className="text-xs text-slate-500"> ({r.bots} bot)</span> : null}</td>
                  <td className="table-td text-xs">{new Date(r.lastSeenAt).toLocaleString('en-IE')}</td>
                  <td className="table-td">{r.redirected ? <span className="text-xs text-emerald-700">✓ Redirect exists</span> : can('seo.write') && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input className="input w-56 py-1 text-xs" placeholder="/new-url/ (empty = 410)" value={targets[r.id] || ''} onChange={(e) => setTargets({ ...targets, [r.id]: e.target.value })} aria-label={`Destination for ${r.path}`} />
                      <button type="button" className="btn btn-primary py-1 text-xs" onClick={() => createRedirect(r)}>{targets[r.id] ? 'Create 301' : 'Mark 410'}</button>
                      <button type="button" className="btn btn-secondary py-1 text-xs" onClick={() => ignore(r)}>{r.ignored ? 'Un-ignore' : 'Ignore'}</button>
                    </div>)}</td>
                </tr>))}
            </tbody>
          </table>
        </div>)}
    </div>
  );
}

/** Bulk redirects: CSV export, and import with a validation dry run (same chain/loop rules as the editor). */
function RedirectImport() {
  const { can } = useAuth();
  const toast = useToast();
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState(null);
  const run = async (dryRun) => {
    try { const r = await api.post('/seo/redirects/import', { csv, dryRun }).then(unwrap); setResult(r); if (!dryRun) toast(`Imported: ${r.created} created, ${r.updated} updated`); } catch (e) { toast(apiError(e).message, 'error'); }
  };
  const download = async () => {
    const r = await api.get('/seo/redirects/export', { responseType: 'blob' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(r.data); a.download = `redirects-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const readFile = (f) => f && f.text().then((t) => { setCsv(t); setResult(null); });
  return (
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-secondary" onClick={download}>Download all redirects (CSV)</button></div>
      {can('seo.write') && (<>
        <p className="text-sm text-slate-600">CSV columns: <code>from,to,code,match,note</code> (the SEO migration file's <code>existing_url,new_url</code> columns also work). Full URLs on this site are stored as paths. A destination that is itself redirected is flattened to its final URL; loops are rejected. Run <b>Check</b> first.</p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => readFile(e.target.files?.[0])} aria-label="CSV file" />
        <textarea className="input min-h-40 font-mono text-xs" value={csv} onChange={(e) => { setCsv(e.target.value); setResult(null); }} placeholder={'from,to,code\n/old-page/,/new-page/,301'} aria-label="CSV content" />
        <div className="flex gap-2"><button type="button" className="btn btn-secondary" disabled={!csv} onClick={() => run(true)}>Check</button><button type="button" className="btn btn-primary" disabled={!csv || !result?.dryRun || result.errors.length > 0} onClick={() => run(false)}>Import</button></div>
      </>)}
      {result && (
        <div className="text-sm">
          <p><b>{result.dryRun ? 'Check' : 'Import'}:</b> {result.rows} rows — {result.created} new, {result.updated} changed, {result.unchanged} unchanged, {result.errors.length} errors</p>
          {result.errors.length > 0 && <ul className="mt-2 space-y-1 text-xs text-red-700">{result.errors.slice(0, 100).map((e) => <li key={e.line}>Line {e.line} ({e.from}): {e.message}</li>)}</ul>}
        </div>)}
    </div>
  );
}
