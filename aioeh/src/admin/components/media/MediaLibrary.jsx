'use client';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UploadCloud, Search, Trash2, RefreshCw, Link2, Check, Film, Image as ImageIcon, FileText } from 'lucide-react';
import { api, apiError, unwrap } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { cn, Spinner, Pagination, MediaThumb, formatBytes, formatDate, useConfirm, useToast, ErrorBox, Modal, thumb } from '../ui/index.jsx';

export const useMediaItem = (id) =>
  useQuery({ queryKey: ['media-item', id], queryFn: () => api.get(`/media/${encodeURIComponent(id)}`).then(unwrap), enabled: Boolean(id), staleTime: 60_000, retry: false });

function Uploader({ folder, onDone, accept }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(null);
  const [errors, setErrors] = useState([]);
  const qc = useQueryClient();
  const toast = useToast();
  const send = async (files) => {
    if (!files?.length) return;
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    fd.append('folder', folder || 'uploads');
    setErrors([]);
    setProgress(0);
    try {
      const r = await api.post('/media/upload', fd, { onUploadProgress: (e) => setProgress(Math.round((e.loaded / (e.total || 1)) * 100)) });
      setErrors(r.data.failed || []);
      qc.invalidateQueries({ queryKey: ['media'] });
      if (r.data.data.length) toast(`${r.data.data.length} file${r.data.data.length > 1 ? 's' : ''} uploaded`);
      onDone?.(r.data.data);
    } catch (e) {
      const err = apiError(e);
      setErrors(e.response?.data?.failed || [{ file: 'Upload', message: err.message }]);
    } finally {
      setProgress(null);
    }
  };
  return (
    <div>
      <button type="button" onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); send(e.dataTransfer.files); }}
        className={cn('flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-sm transition', drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-white hover:border-brand-400')}>
        <UploadCloud className="text-brand-600" size={26} />
        <span className="font-semibold text-ink">{progress != null ? `Uploading… ${progress}%` : 'Drop files here or click to upload'}</span>
        <span className="text-xs text-slate-500">JPG, PNG, WebP, AVIF, HEIC (optimised automatically) · MP4/WebM video · PDF — up to 20 files</span>
      </button>
      <input ref={input} type="file" multiple hidden accept={accept === 'video' ? 'video/mp4,video/webm,video/quicktime' : accept === 'image' ? 'image/*' : 'image/*,video/mp4,video/webm,video/quicktime,application/pdf'} onChange={(e) => { send(e.target.files); e.target.value = ''; }} aria-label="Upload files" />
      {errors.length > 0 && <ul className="mt-2 space-y-1 text-xs text-red-600" role="alert">{errors.map((e, i) => <li key={i}>{e.file}: {e.message}</li>)}</ul>}
    </div>
  );
}

function Details({ id, onClose, canWrite, canDelete }) {
  const { data: m, isLoading } = useMediaItem(id);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const replaceInput = useRef(null);
  useEffect(() => { if (m) setForm({ alt: m.alt || '', title: m.title || '', description: m.description || '', folder: m.folder || 'uploads', tags: (m.tags || []).join(', '), focal: m.focal }); }, [m]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['media'] }); qc.invalidateQueries({ queryKey: ['media-item', id] }); };
  const save = useMutation({
    mutationFn: () => api.patch(`/media/${id}`, { ...form, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean) }),
    onSuccess: () => { refresh(); toast('Media details saved'); setErr(null); }, onError: (e) => setErr(apiError(e)),
  });
  const replace = async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    try { await api.post(`/media/${id}/replace`, fd); refresh(); toast('File replaced — every page using it now shows the new version'); } catch (e) { setErr(apiError(e)); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this file?', message: 'This cannot be undone.', danger: true, confirmLabel: 'Delete' }))) return;
    try { await api.delete(`/media/${id}`); refresh(); toast('Deleted'); onClose(); } catch (e) { setErr(apiError(e)); }
  };
  if (isLoading || !m || !form) return <Spinner />;
  const setFocal = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setForm({ ...form, focal: { x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) } });
  };
  return (
    <div className="space-y-4">
      {m.kind === 'image' ? (
        <div className="relative cursor-crosshair overflow-hidden rounded-lg bg-slate-100" onClick={canWrite ? setFocal : undefined} title="Click to set the focal point used when cropping">
          <img src={thumb(m, 960)} alt={m.alt} className="w-full" />
          {form.focal && <span className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600/70 shadow" style={{ left: `${form.focal.x}%`, top: `${form.focal.y}%` }} />}
        </div>
      ) : m.kind === 'video' ? <video src={m.src} controls className="w-full rounded-lg bg-black" /> : m.kind === 'external-video' ? <p className="rounded-lg bg-slate-100 p-3 text-sm break-all">{m.url}</p> : <a className="btn btn-secondary" href={m.src} target="_blank" rel="noreferrer">Open PDF</a>}
      <dl className="grid grid-cols-2 gap-2 text-xs text-slate-500">
        <div><dt className="font-semibold">Dimensions</dt><dd>{m.width ? `${m.width} × ${m.height}` : '—'}</dd></div>
        <div><dt className="font-semibold">Size</dt><dd>{formatBytes(m.bytes)} {m.format && `· ${m.format.toUpperCase()}`}</dd></div>
        <div><dt className="font-semibold">Uploaded</dt><dd>{formatDate(m.createdAt)}</dd></div>
        <div><dt className="font-semibold">ID</dt><dd className="break-all">{m.id}</dd></div>
      </dl>
      <ErrorBox error={err} />
      <fieldset disabled={!canWrite} className="space-y-3">
        <div><label className="label" htmlFor="m-alt">Alt text</label><input id="m-alt" className="input" value={form.alt} onChange={(e) => setForm({ ...form, alt: e.target.value })} placeholder="Describe the image for people who can’t see it" />
          {!form.alt && m.kind === 'image' && <p className="help text-amber-700">Missing alt text — required for accessibility and SEO.</p>}</div>
        <div><label className="label" htmlFor="m-title">Title</label><input id="m-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div><label className="label" htmlFor="m-desc">Description</label><textarea id="m-desc" rows={2} className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="m-folder">Folder</label><input id="m-folder" className="input" value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} /></div>
          <div><label className="label" htmlFor="m-tags">Tags</label><input id="m-tags" className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="wedding, glass marquee" /></div>
        </div>
      </fieldset>
      <div>
        <p className="label">Used in ({m.usage?.length || 0})</p>
        {m.usage?.length ? <ul className="space-y-1 text-sm">{m.usage.map((u) => <li key={`${u.entityType}-${u.entityId}`} className="flex justify-between gap-2 rounded bg-slate-50 px-2 py-1"><span className="truncate">{u.label}</span><span className="text-xs text-slate-500">{u.entityType}</span></li>)}</ul> : <p className="text-sm text-slate-500">Not used anywhere.</p>}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        {canWrite && <button type="button" className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save details'}</button>}
        {canWrite && m.provider !== 'external' && <><button type="button" className="btn btn-secondary" onClick={() => replaceInput.current?.click()}><RefreshCw size={15} /> Replace file</button><input ref={replaceInput} type="file" hidden accept={m.kind === 'image' ? 'image/*' : 'video/*,application/pdf'} onChange={(e) => e.target.files[0] && replace(e.target.files[0])} aria-label="Replacement file" /></>}
        {canDelete && <button type="button" className="btn btn-ghost text-red-600" onClick={remove} disabled={m.usage?.length > 0} title={m.usage?.length ? 'Remove it from the places it is used first' : 'Delete'}><Trash2 size={15} /> Delete</button>}
      </div>
    </div>
  );
}

/**
 * Media library. In picker mode (`onSelect`) clicking chooses items; otherwise it opens the details panel.
 * @param {{ onSelect?: (items: any[]) => void, multiple?: boolean, accept?: 'image'|'video'|'any', selectedIds?: string[] }} p
 */
export function MediaLibrary({ onSelect, multiple = false, accept = 'any', selectedIds = [] }) {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState(accept === 'image' ? 'image' : accept === 'video' ? 'video' : '');
  const [folder, setFolder] = useState('');
  const [unused, setUnused] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [picked, setPicked] = useState([]);
  const [extOpen, setExtOpen] = useState(false);
  const [ext, setExt] = useState({ url: '', title: '' });
  const [extErr, setExtErr] = useState(null);
  const qc = useQueryClient();
  const params = { q: q || undefined, kind: kind || undefined, folder: folder || undefined, unused: unused ? 'true' : undefined, page, limit: 48 };
  const list = useQuery({ queryKey: ['media', params], queryFn: () => api.get('/media', { params }).then((r) => r.data), placeholderData: (p) => p });
  const folders = useQuery({ queryKey: ['media', 'folders'], queryFn: () => api.get('/media/folders').then(unwrap) });
  useEffect(() => setPage(1), [q, kind, folder, unused]);
  const picker = Boolean(onSelect);
  const toggle = (m) => {
    if (!multiple) return onSelect([m]);
    setPicked((p) => (p.some((x) => x.id === m.id) ? p.filter((x) => x.id !== m.id) : [...p, m]));
  };
  const addExternal = async () => {
    try { const r = await api.post('/media/external', ext); qc.invalidateQueries({ queryKey: ['media'] }); setExtOpen(false); setExt({ url: '', title: '' }); if (picker && !multiple) onSelect([r.data.data]); } catch (e) { setExtErr(apiError(e)); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
      <div className="min-w-0 space-y-4">
        {can('media.write') && <Uploader folder={folder || 'uploads'} accept={accept} onDone={(items) => picker && !multiple && items.length === 1 && onSelect(items)} />}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search title, alt text, file name, tags…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search media" /></div>
          <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type"><option value="">All types</option><option value="image">Images</option><option value="video">Uploaded videos</option><option value="external-video">YouTube/Vimeo</option><option value="document">Documents</option></select>
          <select className="input w-auto" value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder"><option value="">All folders</option>{folders.data?.map((f) => <option key={f.folder} value={f.folder}>{f.folder} ({f.count})</option>)}</select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unused} onChange={(e) => setUnused(e.target.checked)} /> Unused only</label>
          {can('media.write') && <button type="button" className="btn btn-secondary" onClick={() => setExtOpen(true)}><Link2 size={15} /> Add video link</button>}
        </div>
        {list.isLoading ? <Spinner /> : (
          <>
            <p className="text-xs text-slate-500">{list.data?.meta.total} items</p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {list.data?.data.map((m) => {
                const sel = picked.some((x) => x.id === m.id) || selectedIds.includes(m.id);
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => (picker ? toggle(m) : setOpen(m.id))} className={cn('group relative block w-full overflow-hidden rounded-lg border bg-white text-left transition', sel ? 'border-brand-600 ring-2 ring-brand-200' : 'border-slate-200 hover:border-brand-400')} aria-pressed={picker ? sel : undefined} aria-label={`${m.title || m.id}${m.alt ? `: ${m.alt}` : ''}`}>
                      <MediaThumb media={m} className="aspect-square w-full" />
                      <span className="block truncate px-2 py-1.5 text-xs font-medium">{m.title || m.originalName || m.id}</span>
                      <span className="absolute top-1.5 left-1.5 flex gap-1">
                        {m.kind !== 'image' && <span className="badge bg-slate-900/75 text-white">{m.kind === 'document' ? <FileText size={12} /> : <Film size={12} />}</span>}
                        {m.kind === 'image' && !m.alt && <span className="badge bg-amber-400 text-amber-950" title="Missing alt text">alt</span>}
                        {m.usageCount === 0 && <span className="badge bg-white/90 text-slate-500">unused</span>}
                      </span>
                      {sel && <span className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-brand-700 text-white"><Check size={14} /></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!list.data?.data.length && <p className="py-10 text-center text-sm text-slate-500"><ImageIcon className="mx-auto mb-2 text-slate-300" /> No media found.</p>}
            <Pagination page={list.data?.meta.page} pages={list.data?.meta.pages} onPage={setPage} />
          </>
        )}
        {picker && multiple && (
          <div className="sticky bottom-0 flex items-center justify-between rounded-lg border border-slate-200 bg-white p-3 shadow">
            <span className="text-sm">{picked.length} selected</span>
            <button type="button" className="btn btn-primary" disabled={!picked.length} onClick={() => onSelect(picked)}>Add selected</button>
          </div>
        )}
      </div>
      {!picker && open && (
        <aside className="card w-full p-4 lg:sticky lg:top-4 lg:w-96 lg:self-start" aria-label="Media details">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Details</h2><button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>Close</button></div>
          <Details id={open} onClose={() => setOpen(null)} canWrite={can('media.write')} canDelete={can('media.delete')} />
        </aside>
      )}
      <Modal open={extOpen} onClose={() => setExtOpen(false)} title="Add a YouTube or Vimeo video" size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setExtOpen(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={addExternal}>Add video</button></>}>
        <ErrorBox error={extErr} />
        <div className="mt-2 space-y-3"><div><label className="label" htmlFor="ext-url">Video URL</label><input id="ext-url" className="input" value={ext.url} onChange={(e) => setExt({ ...ext, url: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" /></div>
          <div><label className="label" htmlFor="ext-title">Title</label><input id="ext-title" className="input" value={ext.title} onChange={(e) => setExt({ ...ext, title: e.target.value })} /></div></div>
      </Modal>
    </div>
  );
}

export function MediaPickerModal({ open, onClose, onSelect, multiple, accept }) {
  return (
    <Modal open={open} onClose={onClose} title={multiple ? 'Choose media' : 'Choose a file'} size="xl">
      {open && <MediaLibrary onSelect={(items) => { onSelect(items); onClose(); }} multiple={multiple} accept={accept} />}
    </Modal>
  );
}
