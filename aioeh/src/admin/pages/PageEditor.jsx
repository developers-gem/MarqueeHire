'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, Link, useBlocker } from '@/admin/lib/nav.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowLeft, GripVertical, Eye, EyeOff, Copy, Trash2, Plus, Save, Send, ExternalLink, History, Settings2, Undo2, ArrowUp, ArrowDown, AlertTriangle, MonitorSmartphone, BookmarkPlus } from 'lucide-react';
import { api, apiError, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useSchemas } from '../lib/schemas.js';
import { SITE } from '../components/layout/AdminLayout.jsx';
import { SchemaForm, defaultsFor } from '../components/schema/SchemaForm.jsx';
import { cn, Spinner, StatusBadge, Tabs, Modal, Drawer, ErrorBox, useToast, useConfirm, formatDate } from '../components/ui/index.jsx';

const newSectionId = (type) => `${type.slice(0, 6).toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`;
const pick = (p) => ({ title: p.title, path: p.path, template: p.template, blocks: p.blocks || [], footerBlocks: p.footerBlocks || [], seo: p.seo || {} });

function SectionRow({ s, meta, index, total, selected, hasError, onSelect, onToggle, onDuplicate, onRemove, onMove, readOnly }) {
  const sortable = useSortable({ id: s.id, disabled: readOnly });
  const summary = s.data?.heading || s.data?.eyebrow || s.data?.items?.[0]?.label || '';
  return (
    <li ref={sortable.setNodeRef} style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}
      className={cn('group flex items-center gap-1 rounded-lg border bg-white pr-1 transition', selected ? 'border-brand-600 ring-2 ring-brand-100' : hasError ? 'border-red-300' : 'border-slate-200 hover:border-slate-300', !s.enabled && 'opacity-60')}>
      {!readOnly && <button type="button" {...sortable.attributes} {...sortable.listeners} className="btn btn-ghost btn-icon cursor-grab" aria-label={`Drag ${meta?.label || s.type}`}><GripVertical size={16} /></button>}
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 py-2 pl-1 text-left" aria-current={selected ? 'true' : undefined}>
        <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">{meta?.label || s.type}{hasError && <AlertTriangle size={12} className="text-red-600" />}{(s.settings?.hideOnMobile || s.settings?.hideOnDesktop) && <MonitorSmartphone size={12} />}</span>
        <span className="block truncate text-sm font-medium text-ink">{summary || <em className="text-slate-400">No heading</em>}</span>
      </button>
      {!readOnly && (
        <span className="flex opacity-70 group-hover:opacity-100">
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up"><ArrowUp size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => onMove(1)} disabled={index === total - 1} aria-label="Move down"><ArrowDown size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onToggle} aria-label={s.enabled ? 'Hide section' : 'Show section'} title={s.enabled ? 'Visible — click to hide' : 'Hidden — click to show'}>{s.enabled ? <Eye size={14} /> : <EyeOff size={14} />}</button>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onDuplicate} aria-label="Duplicate section"><Copy size={14} /></button>
          <button type="button" className="btn btn-ghost btn-icon text-red-600" onClick={onRemove} aria-label="Delete section"><Trash2 size={14} /></button>
        </span>
      )}
    </li>
  );
}

function SectionList({ list, listKey, types, selected, setSelected, errorsByBlock, update, readOnly, onAdd }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const set = (next) => update(listKey, next);
  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && set(arrayMove(list, list.findIndex((b) => b.id === active.id), list.findIndex((b) => b.id === over.id)))}>
        <SortableContext items={list.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1.5">
            {list.map((s, i) => (
              <SectionRow key={s.id} s={s} meta={types[s.type]} index={i} total={list.length} selected={selected?.id === s.id} hasError={Boolean(errorsByBlock[`${listKey}.${i}`])} readOnly={readOnly}
                onSelect={() => setSelected({ list: listKey, id: s.id })}
                onToggle={() => set(list.map((b) => (b.id === s.id ? { ...b, enabled: !b.enabled } : b)))}
                onDuplicate={() => { const copy = { ...structuredClone(s), id: newSectionId(s.type) }; set([...list.slice(0, i + 1), copy, ...list.slice(i + 1)]); setSelected({ list: listKey, id: copy.id }); }}
                onRemove={() => { set(list.filter((b) => b.id !== s.id)); if (selected?.id === s.id) setSelected(null); }}
                onMove={(d) => set(arrayMove(list, i, i + d))} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!readOnly && <button type="button" className="btn btn-secondary mt-2 w-full" onClick={() => onAdd(listKey)}><Plus size={15} /> Add section</button>}
    </>
  );
}

export default function PageEditor() {
  const { id } = useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const schemas = useSchemas();
  const { data: page, isLoading, error, refetch } = useQuery({ queryKey: ['page', id], queryFn: () => api.get(`/pages/${id}`).then(unwrap) });
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState(null); // { list, id } | null → page settings
  const [tab, setTab] = useState('content');
  const [errors, setErrors] = useState({});
  const [saveErr, setSaveErr] = useState(null);
  const [busy, setBusy] = useState('');
  const [palette, setPalette] = useState(null);
  const library = useQuery({ queryKey: ['section-library'], queryFn: () => api.get('/sections', { params: { limit: 200 } }).then(unwrap), enabled: Boolean(palette) });
  const [revOpen, setRevOpen] = useState(false);
  const readOnly = !can('pages.write');

  useEffect(() => { if (page && !dirty) setDraft(pick(page)); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const h = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const types = schemas.data?.blocks.types || {};
  const seoSchema = schemas.data?.collections.posts.schema.properties.seo;
  const update = useCallback((key, value) => { setDraft((d) => ({ ...d, [key]: value })); setDirty(true); }, []);
  const errorsByBlock = useMemo(() => {
    const out = {};
    for (const [k, v] of Object.entries(errors)) { const m = /^(blocks|footerBlocks)\.(\d+)\.(.*)$/.exec(k); if (m) (out[`${m[1]}.${m[2]}`] ||= {})[m[3]] = v; }
    return out;
  }, [errors]);

  const save = useCallback(async ({ quiet } = {}) => {
    setBusy('save'); setSaveErr(null);
    try {
      const saved = await api.put(`/pages/${id}`, { ...draft, expectedUpdatedAt: page.updatedAt }).then(unwrap);
      qc.setQueryData(['page', id], saved);
      qc.invalidateQueries({ queryKey: ['pages'] });
      setDirty(false); setErrors({});
      if (!quiet) toast('Draft saved — not live until you publish');
      return true;
    } catch (e) {
      const err = apiError(e);
      setErrors(err.fields); setSaveErr(err);
      const first = Object.keys(err.fields).map((k) => /^(blocks|footerBlocks)\.(\d+)\./.exec(k)).find(Boolean);
      if (first) { const list = draft[first[1]]; setSelected({ list: first[1], id: list[Number(first[2])].id }); setTab(Object.keys(err.fields).some((k) => k.startsWith(`${first[1]}.${first[2]}.settings`)) ? 'settings' : 'content'); }
      else if (err.fields.title || err.fields.path || Object.keys(err.fields).some((k) => k.startsWith('seo'))) setSelected(null);
      toast(err.message, 'error');
      return false;
    } finally { setBusy(''); }
  }, [draft, id, page, qc, toast]);

  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (dirty && !readOnly) save(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [dirty, readOnly, save]);

  const run = async (label, fn, msg) => {
    setBusy(label);
    try { await fn(); await refetch(); qc.invalidateQueries({ queryKey: ['pages'] }); if (msg) toast(msg); } catch (e) { toast(apiError(e).message, 'error'); } finally { setBusy(''); }
  };
  const publish = async () => {
    if (dirty && !(await save({ quiet: true }))) return;
    await run('publish', () => api.post(`/pages/${id}/publish`), 'Published — the live website is updated');
  };
  const preview = async () => {
    const win = window.open('about:blank', '_blank'); // open synchronously to avoid popup blockers
    if (dirty && !(await save({ quiet: true }))) return win?.close();
    try { const r = await api.post(`/pages/${id}/preview`).then(unwrap); if (win) win.location.href = r.url; } catch (e) { win?.close(); toast(apiError(e).message, 'error'); }
  };
  const insertSection = (s) => {
    const list = draft[palette];
    const idx = selected?.list === palette ? list.findIndex((b) => b.id === selected.id) + 1 : list.length;
    update(palette, [...list.slice(0, idx), s, ...list.slice(idx)]);
    setSelected({ list: palette, id: s.id });
    setTab('content');
    setPalette(null);
  };
  const fromLibrary = async (libId) => {
    try { const s = await api.post(`/sections/${libId}/instantiate`).then(unwrap); insertSection({ ...s, id: newSectionId(s.type) }); toast('Section inserted from the library'); } catch (e) { toast(apiError(e).message, 'error'); }
  };
  const saveToLibrary = async () => {
    const name = window.prompt('Name this section for the library', `${types[section.type]?.label || section.type} — ${draft.title}`);
    if (!name) return;
    try { await api.post('/sections', { name, section: { type: section.type, data: section.data, settings: section.settings || {} } }); qc.invalidateQueries({ queryKey: ['section-library'] }); toast('Saved to the section library'); } catch (e) { toast(apiError(e).message, 'error'); }
  };
  const addSection = (type) => {
    const t = types[type];
    const data = defaultsFor(t.schema);
    if ('heading' in (t.schema.properties || {}) && !data.heading) data.heading = t.label;
    const s = { id: newSectionId(type), type, enabled: true, settings: {}, data };
    const list = draft[palette];
    const idx = selected?.list === palette ? list.findIndex((b) => b.id === selected.id) + 1 : list.length;
    update(palette, [...list.slice(0, idx), s, ...list.slice(idx)]);
    setSelected({ list: palette, id: s.id });
    setTab('content');
    setPalette(null);
  };

  if (isLoading || schemas.isLoading || !draft) return error ? <ErrorBox error={apiError(error)} /> : <Spinner />;
  const list = selected ? draft[selected.list] : null;
  const index = list ? list.findIndex((b) => b.id === selected.id) : -1;
  const section = index >= 0 ? list[index] : null;
  const sectionErrors = section ? errorsByBlock[`${selected.list}.${index}`] || {} : {};
  const setSection = (patch) => update(selected.list, list.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  const groups = Object.entries(types).reduce((acc, [k, t]) => ((acc[t.group] ||= []).push([k, t]), acc), {});
  const showFooter = draft.template === 'collection' || draft.footerBlocks.length > 0;

  return (
    <div>
      <div className="sticky top-14 z-10 -mx-4 mb-5 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
        <Link to="/pages" className="btn btn-ghost btn-icon" aria-label="Back to pages"><ArrowLeft size={18} /></Link>
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-lg font-bold">{draft.title}</h1>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500"><span className="font-mono">{draft.path}</span><StatusBadge status={page.status} />{(dirty || (page.dirty && page.status === 'published')) && <span className="badge bg-amber-50 text-amber-700">{dirty ? 'unsaved changes' : 'unpublished changes'}</span>}{page.published && <span>· live v{page.version} {formatDate(page.published.publishedAt, true)}</span>}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => setRevOpen(true)}><History size={15} /> History</button>
        <button type="button" className="btn btn-secondary" onClick={preview} disabled={Boolean(busy)}><Eye size={15} /> Preview</button>
        {page.status === 'published' && <a className="btn btn-ghost" href={`${SITE}${page.published?.path || page.path}`} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Live</a>}
        {!readOnly && <button type="button" className="btn btn-secondary" onClick={() => save()} disabled={!dirty || Boolean(busy)}><Save size={15} /> {busy === 'save' ? 'Saving…' : 'Save draft'}</button>}
        {can('pages.publish') && page.status === 'published' && page.dirty && !dirty && <button type="button" className="btn btn-ghost" onClick={async () => (await confirm({ title: 'Discard unpublished changes?', message: 'The draft will be reset to the live version.', danger: true, confirmLabel: 'Discard' })) && run('discard', () => api.post(`/pages/${id}/discard`).then(() => setDirty(false)), 'Draft reset to the live version')}><Undo2 size={15} /> Discard</button>}
        {can('pages.publish') && page.status === 'published' && page.path !== '/' && <button type="button" className="btn btn-ghost text-amber-700" onClick={async () => (await confirm({ title: 'Unpublish this page?', message: 'Visitors will get a “page not found” until it is published again.', confirmLabel: 'Unpublish' })) && run('unpublish', () => api.post(`/pages/${id}/unpublish`), 'Page unpublished')}>Unpublish</button>}
        {can('pages.publish') && <button type="button" className="btn btn-success" onClick={publish} disabled={Boolean(busy) || (!dirty && !page.dirty && page.status === 'published')}><Send size={15} /> {busy === 'publish' ? 'Publishing…' : 'Publish'}</button>}
      </div>
      {saveErr && Object.keys(saveErr.fields).length === 0 && <div className="mb-4"><ErrorBox error={saveErr} title="Could not save" /></div>}
      {readOnly && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">You have read-only access to pages.</p>}

      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <div className="space-y-4 xl:sticky xl:top-32 xl:self-start">
          <button type="button" onClick={() => setSelected(null)} className={cn('card flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold', !selected && 'border-brand-600 ring-2 ring-brand-100', (errors.title || errors.path || Object.keys(errors).some((k) => k.startsWith('seo'))) && 'border-red-300')}><Settings2 size={16} /> Page settings & SEO</button>
          <section aria-label="Page sections">
            <h2 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Sections ({draft.blocks.length})</h2>
            <SectionList list={draft.blocks} listKey="blocks" types={types} selected={selected} setSelected={(s) => { setSelected(s); setTab('content'); }} errorsByBlock={errorsByBlock} update={update} readOnly={readOnly} onAdd={setPalette} />
          </section>
          {showFooter && (
            <section aria-label="Sections after the listing">
              <h2 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">After the listing ({draft.footerBlocks.length})</h2>
              <SectionList list={draft.footerBlocks} listKey="footerBlocks" types={types} selected={selected} setSelected={(s) => { setSelected(s); setTab('content'); }} errorsByBlock={errorsByBlock} update={update} readOnly={readOnly} onAdd={setPalette} />
            </section>
          )}
        </div>

        <div className="card min-w-0 p-5">
          {!section ? (
            <>
              <h2 className="mb-4 text-lg font-bold">Page settings</h2>
              <fieldset disabled={readOnly} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className="label" htmlFor="pg-title">Page title</label><input id="pg-title" className="input" value={draft.title} aria-invalid={errors.title ? 'true' : undefined} onChange={(e) => update('title', e.target.value)} />{errors.title && <p className="error">{errors.title}</p>}</div>
                  <div><label className="label" htmlFor="pg-path">URL</label><input id="pg-path" className="input font-mono" value={draft.path} disabled={page.system} aria-invalid={errors.path ? 'true' : undefined} onChange={(e) => update('path', e.target.value)} />{errors.path ? <p className="error">{errors.path}</p> : <p className="help">{page.system ? 'Core page — URL is fixed.' : 'Changing the URL of a live page creates an automatic 301 redirect when you publish.'}</p>}</div>
                  <div><label className="label" htmlFor="pg-tpl">Template</label><select id="pg-tpl" className="input" value={draft.template} onChange={(e) => update('template', e.target.value)}>{['standard', 'landing', 'collection', 'legal', 'catalogue', 'utility'].map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                </div>
                {seoSchema && <SchemaForm schema={{ type: 'object', properties: { seo: seoSchema } }} value={{ seo: draft.seo }} onChange={(v) => update('seo', v.seo)} errors={errors} root={draft} />}
              </fieldset>
            </>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{types[section.type]?.label || section.type}</h2><span className="flex items-center gap-2">{!readOnly && <button type="button" className="btn btn-ghost btn-sm" onClick={saveToLibrary}><BookmarkPlus size={14} /> Save to library</button>}<span className="font-mono text-xs text-slate-400">#{section.id}</span></span></div>
              <Tabs value={tab} onChange={setTab} tabs={[{ value: 'content', label: 'Content' }, { value: 'settings', label: 'Section settings' }]} />
              <fieldset disabled={readOnly} className="pt-4">
                {tab === 'content'
                  ? <SchemaForm key={section.id} schema={types[section.type].schema} value={section.data} onChange={(data) => setSection({ data })} errors={sectionErrors} root={section.data} />
                  : <SchemaForm key={`${section.id}-s`} schema={schemas.data.blocks.settings} value={section.settings || {}} onChange={(settings) => setSection({ settings })} errors={Object.fromEntries(Object.entries(sectionErrors).filter(([k]) => k.startsWith('settings.')).map(([k, v]) => [k.slice(9), v]))} />}
              </fieldset>
            </>
          )}
        </div>
      </div>

      <Modal open={Boolean(palette)} onClose={() => setPalette(null)} title="Add a section" size="lg">
        <div className="space-y-5">
          {library.data?.length > 0 && (
            <div><h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">From your section library</h3>
              <div className="grid gap-2 sm:grid-cols-2">{library.data.map((l) => <button key={l.id} type="button" className="rounded-lg border border-brand-200 bg-brand-50/40 px-3 py-2.5 text-left text-sm hover:border-brand-500" onClick={() => fromLibrary(l.id)}><b>{l.name}</b><span className="block text-xs text-slate-500">{types[l.type]?.label || l.type}{l.description ? ` · ${l.description}` : ''}</span></button>)}</div>
            </div>
          )}
          {Object.entries(groups).map(([g, items]) => (
            <div key={g}><h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{g}</h3>
              <div className="grid gap-2 sm:grid-cols-3">{items.map(([k, t]) => <button key={k} type="button" className="rounded-lg border border-slate-200 px-3 py-2.5 text-left text-sm font-semibold hover:border-brand-500 hover:bg-brand-50" onClick={() => addSection(k)}>{t.label}</button>)}</div>
            </div>
          ))}
        </div>
      </Modal>
      <Revisions open={revOpen} onClose={() => setRevOpen(false)} id={id} canRestore={!readOnly} onRestored={() => { setDirty(false); refetch(); }} />
      <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} title="Leave without saving?" size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => blocker.reset?.()}>Stay</button><button type="button" className="btn btn-danger" onClick={() => blocker.proceed?.()}>Leave and lose changes</button></>}>
        <p className="text-sm">You have unsaved changes to this page.</p>
      </Modal>
    </div>
  );
}

function Revisions({ open, onClose, id, canRestore, onRestored }) {
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['revisions', id], queryFn: () => api.get(`/pages/${id}/revisions`).then(unwrap), enabled: open });
  return (
    <Drawer open={open} onClose={onClose} title="Published versions">
      {isLoading ? <Spinner /> : !data?.length ? <p className="text-sm text-slate-500">This page has not been published from the CMS yet.</p> : (
        <ol className="space-y-2">
          {data.map((r) => (
            <li key={r.id} className="card flex items-center justify-between gap-3 p-3 text-sm">
              <span><b>Version {r.version}</b><br /><span className="text-xs text-slate-500">{r.by} · {formatDate(r.at, true)}</span>{r.note && <><br /><em>{r.note}</em></>}</span>
              {canRestore && <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { try { await api.post(`/pages/${id}/revisions/${r.id}/restore`); toast(`Version ${r.version} restored into the draft — publish to make it live`); onRestored(); onClose(); } catch (e) { toast(apiError(e).message, 'error'); } }}>Restore to draft</button>}
            </li>
          ))}
        </ol>
      )}
    </Drawer>
  );
}
