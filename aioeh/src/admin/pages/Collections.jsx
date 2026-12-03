'use client';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useBlocker } from '@/admin/lib/nav.jsx';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Plus, Search, Copy, Trash2, ArrowLeft, Save, Eye, ExternalLink, GripVertical, ArrowUpDown } from 'lucide-react';
import { api, apiError, unwrap, COL_PATH } from '../lib/api.js';
import { PRICING_UNITS } from '#shared/hire';
import { useAuth } from '../lib/auth.jsx';
import { useSchemas } from '../lib/schemas.js';
import { SITE, Guard } from '../components/layout/AdminLayout.jsx';
import { SchemaForm, defaultsFor, slugify, norm } from '../components/schema/SchemaForm.jsx';
import { useMediaItem } from '../components/media/MediaLibrary.jsx';
import { PageTitle, Spinner, StatusBadge, Pagination, ErrorBox, EmptyState, MediaThumb, formatEUR, formatDate, useConfirm, useToast, Modal } from '../components/ui/index.jsx';

const PUBLIC_PATH = {
  products: (d) => `/product/${d.slug}/`, categories: (d) => `/product-hire/${d.slug}/`, posts: (d) => `/news/${d.slug}/`,
  galleries: (d) => `/gallery/${d.slug}/`, caseStudies: (d) => `/real-events/${d.slug}/`, jobs: (d) => `/careers/${d.slug}/`,
};
const PREVIEWABLE = ['products', 'posts', 'caseStudies'];

function Thumb({ id }) {
  const { data } = useMediaItem(id);
  return <MediaThumb media={data} className="h-10 w-14 rounded border border-slate-200" size={120} />;
}

function Cell({ col, row }) {
  const [key, src] = col.split(':');
  if (key === 'image') { const v = src.split('.').reduce((o, k) => o?.[k], row); return v ? <Thumb id={v} /> : <div className="h-10 w-14 rounded bg-slate-100" />; }
  if (key === 'price') return row.orderMode === 'quote' || !(row.priceExVatCents > 0) ? <span className="text-slate-500">Quote{row.priceExVatCents > 0 ? ` (guide ${formatEUR(row.priceExVatCents)})` : ''}</span> : <span>{formatEUR(row.priceExVatCents)} <span className="text-xs text-slate-500">{PRICING_UNITS[row.pricingUnit || 'item']?.label}</span></span>;
  if (key === 'availability') return <span className={`badge ${{ available: 'bg-emerald-50 text-emerald-700', limited: 'bg-amber-50 text-amber-800', on_request: 'bg-sky-50 text-sky-800', unavailable: 'bg-slate-100 text-slate-500' }[row.availability || 'available']}`}>{(row.availability || 'available').replace('_', ' ')}</span>;
  if (key === 'status' || key === 'active' || key === 'featured') return <StatusBadge status={row[key]} label={typeof row[key] === 'boolean' ? (row[key] ? 'yes' : 'no') : undefined} />;
  if (key === 'imageCount') return row.images?.length || 0; // galleries
  if (key === 'publishedAt') return formatDate(row.publishedAt);
  const v = row[key];
  return <span className="line-clamp-2">{Array.isArray(v) ? v.join(', ') : v == null ? '—' : String(v)}</span>;
}

function SortRow({ row, title }) {
  const s = useSortable({ id: row.id });
  return (
    <li ref={s.setNodeRef} style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm">
      <button type="button" {...s.attributes} {...s.listeners} className="btn btn-ghost btn-icon cursor-grab" aria-label={`Drag ${title}`}><GripVertical size={16} /></button>{title}
    </li>
  );
}

export function CollectionList() {
  const { collection } = useParams();
  const schemas = useSchemas();
  const meta = schemas.data?.collections[collection];
  return meta ? <Guard perm={`${meta.permission}.read`}><ListInner key={collection} collection={collection} meta={meta} /></Guard> : schemas.isLoading ? <Spinner /> : <EmptyState title="Unknown module" />;
}

function ListInner({ collection, meta }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({});
  const [page, setPage] = useState(1);
  const [ordering, setOrdering] = useState(null);
  const params = { q: q || undefined, page, limit: 25, ...filters };
  const { data, isLoading, error } = useQuery({ queryKey: ['col', collection, params], queryFn: () => api.get(`${COL_PATH[collection]}`, { params }).then((r) => r.data), placeholderData: (p) => p });
  useEffect(() => setPage(1), [q, filters]);
  const props = meta.schema.properties;
  const act = async (fn, msg) => { try { await fn(); qc.invalidateQueries({ queryKey: ['col', collection] }); toast(msg); } catch (e) { toast(apiError(e).message, 'error'); } };
  const openOrdering = async () => setOrdering((await api.get(`${COL_PATH[collection]}`, { params: { limit: 200 } })).data.data);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const title = (r) => r[meta.titleField] || r.id;
  return (
    <>
      <PageTitle title={meta.label} subtitle={`${data?.meta.total ?? '…'} ${meta.label.toLowerCase()}`} actions={<>
        {meta.orderable && can(`${meta.permission}.write`) && <button type="button" className="btn btn-secondary" onClick={openOrdering}><ArrowUpDown size={15} /> Reorder</button>}
        {can(`${meta.permission}.write`) && <Link to={`/c/${collection}/new`} className="btn btn-primary"><Plus size={16} /> New {meta.singular.toLowerCase()}</Link>}
      </>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder={`Search ${meta.label.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
        {(meta.filters || []).filter((f) => props[f]).map((f) => {
          const n = norm(props[f]);
          const opts = n.enum || (n.type === 'boolean' ? ['true', 'false'] : null);
          if (!opts) return null;
          return <select key={f} className="input w-auto" value={filters[f] || ''} onChange={(e) => setFilters({ ...filters, [f]: e.target.value || undefined })} aria-label={n.title || f}><option value="">{n.title || f}: all</option>{opts.map((o) => <option key={o} value={o}>{String(o)}</option>)}</select>;
        })}
      </div>
      <ErrorBox error={error && apiError(error)} />
      {isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title={`No ${meta.label.toLowerCase()} found`} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50"><tr>{meta.columns.map((c) => <th key={c} className="table-th">{c.startsWith('image') ? <span className="sr-only">Image</span> : norm(props[c] || {}).title || c}</th>)}<th className="table-th"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.data.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  {meta.columns.map((c, i) => <td key={c} className="table-td">{i === meta.columns.findIndex((x) => !x.startsWith('image')) ? <Link to={`/c/${collection}/${r.id}`} className="font-semibold text-ink hover:text-brand-700"><Cell col={c} row={r} /></Link> : <Cell col={c} row={r} />}</td>)}
                  <td className="table-td"><div className="flex justify-end gap-1">
                    {PUBLIC_PATH[collection] && r.status === 'published' && <a href={`${SITE}${PUBLIC_PATH[collection](r)}`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-icon" aria-label={`View ${title(r)} on the website`}><ExternalLink size={15} /></a>}
                    {can(`${meta.permission}.write`) && <button type="button" className="btn btn-ghost btn-icon" aria-label={`Duplicate ${title(r)}`} onClick={() => act(() => api.post(`${COL_PATH[collection]}/${r.id}/duplicate`), 'Duplicated as a draft')}><Copy size={15} /></button>}
                    {can(`${meta.permission}.delete`) && <button type="button" className="btn btn-ghost btn-icon text-red-600" aria-label={`Delete ${title(r)}`} onClick={async () => (await confirm({ title: `Delete “${title(r)}”?`, message: 'This cannot be undone.', danger: true, confirmLabel: 'Delete' })) && act(() => api.delete(`${COL_PATH[collection]}/${r.id}`), 'Deleted')}><Trash2 size={15} /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}
      <Modal open={Boolean(ordering)} onClose={() => setOrdering(null)} title={`Reorder ${meta.label.toLowerCase()}`} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOrdering(null)}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => act(() => api.post(`${COL_PATH[collection]}/reorder`, { ids: ordering.map((r) => r.id) }), 'Order saved').then(() => setOrdering(null))}>Save order</button></>}>
        {ordering && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && setOrdering(arrayMove(ordering, ordering.findIndex((r) => r.id === active.id), ordering.findIndex((r) => r.id === over.id)))}>
            <SortableContext items={ordering.map((r) => r.id)} strategy={verticalListSortingStrategy}><ul className="space-y-1.5">{ordering.map((r) => <SortRow key={r.id} row={r} title={title(r)} />)}</ul></SortableContext>
          </DndContext>
        )}
      </Modal>
    </>
  );
}

export function CollectionEdit() {
  const { collection, id } = useParams();
  const schemas = useSchemas();
  const meta = schemas.data?.collections[collection];
  if (!meta) return schemas.isLoading ? <Spinner /> : <EmptyState title="Unknown module" />;
  return <Guard perm={`${meta.permission}.read`}><EditInner key={`${collection}-${id}`} collection={collection} id={id} meta={meta} /></Guard>;
}

function EditInner({ collection, id, meta }) {
  const isNew = id === 'new';
  const { can } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, error } = useQuery({ queryKey: ['col-item', collection, id], queryFn: () => api.get(`${COL_PATH[collection]}/${id}`).then(unwrap), enabled: !isNew });
  const [value, setValue] = useState(isNew ? defaultsFor(meta.schema) : null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState({});
  const [err, setErr] = useState(null);
  const slugTouched = !isNew;
  useEffect(() => { if (data) setValue(data); }, [data]);
  const saved = useRef(false); // set just before the post-create redirect (state updates are not applied yet)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname);
  const canWrite = can(`${meta.permission}.write`);
  const canPublish = can(`${meta.permission}.publish`);
  const save = useMutation({
    mutationFn: (body) => (isNew ? api.post(`${COL_PATH[collection]}`, body) : api.put(`${COL_PATH[collection]}/${id}`, body)).then(unwrap),
    onSuccess: (d) => {
      setDirty(false); setErrors({}); setErr(null);
      qc.invalidateQueries({ queryKey: ['col', collection] });
      qc.setQueryData(['col-item', collection, d.id], d);
      toast(d.status === 'published' ? 'Saved — live on the website' : 'Saved');
      if (isNew) { saved.current = true; nav(`/c/${collection}/${d.id}`, { replace: true }); }
    },
    onError: (e) => { const x = apiError(e); setErrors(x.fields); setErr(x); toast(x.message, 'error'); },
  });
  if (!isNew && (isLoading || !value)) return error ? <ErrorBox error={apiError(error)} /> : <Spinner />;
  const set = (v) => { setValue(v); setDirty(true); };
  const onTitle = (t) => { if (isNew && !slugTouched && 'slug' in meta.schema.properties) setValue((v) => ({ ...v, slug: slugify(t) })); };
  const { id: _i, _id, createdAt, updatedAt, createdBy, updatedBy, __v, ...body } = value;
  const statusEnum = norm(meta.schema.properties.status || {}).enum;
  const preview = async () => { const r = await api.post(`${COL_PATH[collection]}/${id}/preview`).then(unwrap); window.open(r.url, '_blank', 'noopener'); };
  const title = value[meta.titleField] || `New ${meta.singular.toLowerCase()}`;
  return (
    <>
      <PageTitle title={title} back={<Link to={`/c/${collection}`} className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-ink"><ArrowLeft size={14} /> {meta.label}</Link>}
        subtitle={!isNew && <span className="flex items-center gap-2"><StatusBadge status={value.status} /> Updated {formatDate(value.updatedAt, true)}</span>}
        actions={<>
          {!isNew && PREVIEWABLE.includes(collection) && value.status !== 'published' && <button type="button" className="btn btn-secondary" onClick={preview}><Eye size={15} /> Preview</button>}
          {!isNew && PUBLIC_PATH[collection] && value.status === 'published' && <a className="btn btn-ghost" href={`${SITE}${PUBLIC_PATH[collection](value)}`} target="_blank" rel="noreferrer"><ExternalLink size={15} /> View live</a>}
          {canWrite && statusEnum && canPublish && value.status !== 'published' && <button type="button" className="btn btn-success" disabled={save.isPending} onClick={() => save.mutate({ ...body, status: 'published' })}>Save & publish</button>}
          {canWrite && <button type="button" className="btn btn-primary" disabled={save.isPending || (!dirty && !isNew)} onClick={() => save.mutate(body)}><Save size={15} /> {save.isPending ? 'Saving…' : 'Save'}</button>}
        </>} />
      {err && !Object.keys(err.fields).length && <div className="mb-4"><ErrorBox error={err} /></div>}
      {!canPublish && statusEnum && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">You can save drafts. Someone with publish permission needs to make changes live.</p>}
      <fieldset disabled={!canWrite} className="card p-5">
        <SchemaForm schema={meta.schema} value={value} onChange={set} errors={errors} onTitleChange={onTitle} />
      </fieldset>
      <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} title="Leave without saving?" size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => blocker.reset?.()}>Stay</button><button type="button" className="btn btn-danger" onClick={() => blocker.proceed?.()}>Leave</button></>}><p className="text-sm">You have unsaved changes.</p></Modal>
    </>
  );
}
