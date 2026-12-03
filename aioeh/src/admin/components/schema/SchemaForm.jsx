'use client';
/**
 * Schema-driven form engine. Renders JSON Schemas generated from the shared Zod contracts
 * (sections, collections, settings) using `widget` hints, so every CMS module — and any new
 * section type — gets an editor without new frontend code.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2, ChevronDown, ChevronRight, ImagePlus, X, Copy } from 'lucide-react';
import { api, unwrap } from '../../lib/api.js';
import { cn, MediaThumb } from '../ui/index.jsx';
import { MediaPickerModal, useMediaItem } from '../media/MediaLibrary.jsx';
import { RichTextEditor } from './RichTextEditor.jsx';

const META = ['title', 'widget', 'help', 'placeholder', 'accept', 'collection', 'itemLabel', 'enum', 'default'];
/** Collapse anyOf/oneOf wrappers produced by optional()/nullable()/or(literal('')) into one node. */
export function norm(node = {}) {
  const alts = node.anyOf || node.oneOf;
  if (!alts) return node;
  const base = alts.find((x) => x.const === undefined && x.type !== 'null' && !(x.type === 'string' && x.maxLength === 0)) || alts[0];
  const n = norm(base);
  for (const k of META) if (node[k] !== undefined) n[k] = node[k];
  return { ...n, _optional: true };
}
const humanize = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

/** Default value for a schema node (used for new records and new list items). */
export function defaultsFor(node) {
  const n = norm(node);
  if (n.default !== undefined) return structuredClone(n.default);
  if (n.type === 'object') return Object.fromEntries(Object.entries(n.properties || {}).filter(([k]) => (n.required || []).includes(k) || norm(n.properties[k]).default !== undefined).map(([k, v]) => [k, defaultsFor(v)]));
  if (n.type === 'array') return [];
  if (n.type === 'boolean') return false;
  if (n.enum) return n.enum[0];
  if (n.type === 'number' || n.type === 'integer') return n.minimum ?? 0;
  return '';
}

const getIn = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);

export function SchemaForm({ schema, value, onChange, errors = {}, root, pathPrefix = '', exclude = [], onTitleChange }) {
  const n = norm(schema);
  const props = Object.entries(n.properties || {}).filter(([k]) => !exclude.includes(k));
  const v = value || {};
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {props.map(([key, child]) => (
        <Field key={key} name={key} schema={child} required={(n.required || []).includes(key)} value={v[key]} root={root || v} siblings={v}
          path={pathPrefix ? `${pathPrefix}.${key}` : key} errors={errors}
          onChange={(nv) => { onChange({ ...v, [key]: nv }); if (key === 'title' || key === 'name') onTitleChange?.(nv); }} />
      ))}
    </div>
  );
}

const FULL = new Set(['textarea', 'richtext', 'mediaList', 'list', 'stringList', 'refs', 'code', 'seo', 'galleryImages', 'boolList']);

function Field({ name, schema, required, value, onChange, path, errors, root, siblings }) {
  const n = norm(schema);
  const widget = n.widget || (n.enum ? 'select' : n.type === 'boolean' ? 'toggle' : n.type === 'number' || n.type === 'integer' ? 'number' : n.type === 'array' ? (norm(n.items).type === 'object' ? 'list' : 'stringList') : n.type === 'object' ? 'object' : 'text');
  const label = n.title || humanize(name);
  const err = errors[path] || errors[`data.${path}`];
  const id = `f-${path.replace(/[^a-zA-Z0-9]/g, '-')}`;
  const full = FULL.has(widget) || widget === 'object';
  const wrap = (control, opts = {}) => (
    <div className={cn(full || opts.full ? 'sm:col-span-2' : '')}>
      {!opts.noLabel && <label htmlFor={id} className="label">{label}{required && !n._optional && widget !== 'toggle' ? <span className="text-red-600"> *</span> : null}</label>}
      {control}
      {n.help && <p className="help">{n.help}</p>}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
  const common = { id, 'aria-invalid': err ? 'true' : undefined };

  switch (widget) {
    case 'readonly':
      return wrap(<p className="text-sm text-slate-600">{String(value ?? n.default ?? '—')}</p>);
    case 'textarea':
      return wrap(<><textarea {...common} rows={4} className="input" value={value ?? ''} placeholder={n.placeholder} maxLength={n.maxLength} onChange={(e) => onChange(e.target.value)} />{n.maxLength && <p className="help text-right">{(value || '').length}/{n.maxLength}</p>}</>);
    case 'code':
      return wrap(<textarea {...common} rows={8} spellCheck={false} className="input font-mono text-xs" value={value ?? ''} placeholder={n.placeholder} onChange={(e) => onChange(e.target.value)} />);
    case 'richtext':
      return wrap(<RichTextEditor id={id} value={value || ''} onChange={onChange} invalid={Boolean(err)} />);
    case 'select': {
      const opts = n.enum || [];
      return wrap(
        <select {...common} className="input" value={value ?? ''} onChange={(e) => onChange(typeof opts[0] === 'number' ? Number(e.target.value) : e.target.value === '' ? undefined : e.target.value)}>
          {(n._optional || !required) && <option value="">— None —</option>}
          {opts.map((o) => <option key={o} value={o}>{typeof o === 'string' ? humanize(o).replace(/-/g, ' ') : o}</option>)}
        </select>,
      );
    }
    case 'toggle':
      return wrap(
        <label className="flex cursor-pointer items-center gap-2.5 py-1.5">
          <input {...common} type="checkbox" className="h-4 w-4 accent-brand-700" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          <span className="text-sm font-medium text-ink">{label}</span>
        </label>, { noLabel: true });
    case 'number':
      return wrap(<input {...common} type="number" className="input" value={value ?? ''} min={n.minimum} max={n.maximum} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />);
    case 'money':
      return wrap(<div className="relative"><span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-500">€</span><input {...common} type="number" step="0.01" min="0" className="input pl-7" value={value == null ? '' : (value / 100).toFixed(2)} onChange={(e) => onChange(e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))} /></div>);
    case 'date':
      return wrap(<input {...common} type="date" className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />);
    case 'datetime':
      return wrap(<input {...common} type="datetime-local" className="input" value={value ? new Date(value).toISOString().slice(0, 16) : ''} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />);
    case 'slug':
      return wrap(
        <div className="flex gap-2">
          <input {...common} className="input font-mono" value={value ?? ''} onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} />
          <button type="button" className="btn btn-secondary" onClick={() => onChange(slugify(siblings?.title || siblings?.name || ''))}>Generate</button>
        </div>,
      );
    case 'link':
      return wrap(<LinkInput common={common} value={value} onChange={onChange} placeholder={n.placeholder} />);
    case 'media':
      return wrap(<MediaField id={id} value={value} onChange={onChange} accept={n.accept} />);
    case 'mediaList':
      return wrap(<MediaListField value={value || []} onChange={onChange} />);
    case 'galleryImages':
      return wrap(<MediaListField value={(value || []).map((x) => x.media)} captions={value || []} onChange={(ids, caps) => onChange(ids.map((m) => ({ media: m, caption: caps?.find((c) => c.media === m)?.caption })))} withCaptions />);
    case 'refs':
      return wrap(<RefsField id={id} collection={n.collection} value={value || []} onChange={onChange} multiple />);
    case 'refs-single':
      return wrap(<RefsField id={id} collection={n.collection} value={value ? [value] : []} onChange={(v) => onChange(v[0])} />);
    case 'stringList':
      return wrap(<StringList value={value || []} onChange={onChange} label={label} />);
    case 'boolList': {
      const cols = root?.columns || [];
      const vals = cols.map((_, i) => Boolean((value || [])[i]));
      return wrap(<div className="flex flex-wrap gap-3">{cols.map((c, i) => <label key={c + i} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand-700" checked={vals[i]} onChange={(e) => onChange(vals.map((x, j) => (j === i ? e.target.checked : x)))} />{c}</label>)}</div>);
    }
    case 'list':
      return wrap(<ListField schema={n} value={value || []} onChange={onChange} path={path} errors={errors} root={root} />);
    case 'seo':
      return wrap(<SeoPanel schema={n} value={value || {}} onChange={onChange} errors={errors} path={path} root={root} />, { full: true });
    case 'object':
      return (
        <fieldset className="rounded-lg border border-slate-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-bold text-ink">{label}</legend>
          {n._optional && value == null ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange(defaultsFor({ ...n, _optional: false }))}><Plus size={14} /> Add {label.toLowerCase()}</button>
          ) : (
            <>
              <SchemaForm schema={n} value={value} onChange={onChange} errors={errors} pathPrefix={path} root={root} />
              {n._optional && <button type="button" className="btn btn-ghost btn-sm mt-2 text-red-600" onClick={() => onChange(undefined)}>Remove {label.toLowerCase()}</button>}
            </>
          )}
          {err && <p className="error">{err}</p>}
        </fieldset>
      );
    default:
      return wrap(<><input {...common} type="text" className="input" value={value ?? ''} placeholder={n.placeholder} maxLength={n.maxLength} onChange={(e) => onChange(e.target.value)} />{n.maxLength && n.maxLength <= 200 && <p className="help text-right">{(value || '').length}/{n.maxLength}</p>}</>);
  }
}

export const slugify = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);

function LinkInput({ common, value, onChange, placeholder }) {
  const pages = useQuery({ queryKey: ['lookup', 'pages'], queryFn: () => api.get('/lookup/pages').then(unwrap), staleTime: 60_000 });
  const listId = `${common.id}-pages`;
  return (
    <>
      <input {...common} className="input" list={listId} value={value ?? ''} placeholder={placeholder || '/page-url/ or https://…'} onChange={(e) => onChange(e.target.value)} />
      <datalist id={listId}>{pages.data?.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</datalist>
    </>
  );
}

function MediaField({ id, value, onChange, accept = 'image' }) {
  const [open, setOpen] = useState(false);
  const { data: m, isError } = useMediaItem(value);
  return (
    <div className="flex items-center gap-3">
      {value ? (
        <div className="relative">
          <MediaThumb media={m} className="h-20 w-28 rounded-lg border border-slate-200" size={240} />
          {isError && <span className="absolute inset-0 grid place-items-center rounded-lg bg-red-50 text-xs text-red-600">Missing</span>}
        </div>
      ) : <div className="grid h-20 w-28 place-items-center rounded-lg border border-dashed border-slate-300 text-slate-400"><ImagePlus size={22} /></div>}
      <div className="flex flex-col gap-1.5">
        <button id={id} type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>{value ? 'Change' : 'Choose'} {accept === 'video' ? 'video' : 'image'}</button>
        {value && <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={() => onChange(undefined)}>Remove</button>}
        {m && m.kind === 'image' && !m.alt && <span className="text-xs text-amber-700">No alt text</span>}
      </div>
      <MediaPickerModal open={open} onClose={() => setOpen(false)} onSelect={(items) => onChange(items[0]?.id)} accept={accept} />
    </div>
  );
}

function Thumb({ id, onRemove, caption, onCaption }) {
  const { data: m } = useMediaItem(id);
  const s = useSortable({ id });
  return (
    <li ref={s.setNodeRef} style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }} className="relative w-28">
      <button type="button" {...s.attributes} {...s.listeners} className="block cursor-grab" aria-label="Drag to reorder"><MediaThumb media={m} className="h-20 w-28 rounded-lg border border-slate-200" size={240} /></button>
      <button type="button" onClick={onRemove} className="absolute -top-2 -right-2 grid h-6 w-6 place-items-center rounded-full bg-white text-red-600 shadow ring-1 ring-slate-200" aria-label="Remove image"><X size={13} /></button>
      {onCaption && <input className="input mt-1 px-2 py-1 text-xs" placeholder="Caption" value={caption || ''} onChange={(e) => onCaption(e.target.value)} aria-label="Caption" />}
    </li>
  );
}

function MediaListField({ value, onChange, withCaptions, captions = [] }) {
  const [open, setOpen] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const caps = captions;
  return (
    <div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && onChange(arrayMove(value, value.indexOf(active.id), value.indexOf(over.id)), caps)}>
        <SortableContext items={value} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-wrap gap-3">
            {value.map((mid) => (
              <Thumb key={mid} id={mid} onRemove={() => onChange(value.filter((x) => x !== mid), caps.filter((c) => c.media !== mid))}
                caption={withCaptions ? caps.find((c) => c.media === mid)?.caption : undefined}
                onCaption={withCaptions ? (t) => onChange(value, caps.map((c) => (c.media === mid ? { ...c, caption: t } : c))) : undefined} />
            ))}
            <li><button type="button" onClick={() => setOpen(true)} className="grid h-20 w-28 place-items-center rounded-lg border border-dashed border-slate-300 text-slate-500 hover:border-brand-400 hover:text-brand-700"><span className="flex flex-col items-center text-xs"><Plus size={18} />Add images</span></button></li>
          </ul>
        </SortableContext>
      </DndContext>
      <p className="help">{value.length} image(s) · drag to reorder</p>
      <MediaPickerModal open={open} onClose={() => setOpen(false)} multiple accept="image" onSelect={(items) => onChange([...value, ...items.map((i) => i.id).filter((i) => !value.includes(i))], [...caps, ...items.map((i) => ({ media: i.id }))])} />
    </div>
  );
}

function RefsField({ id, collection, value, onChange, multiple }) {
  const { data = [], isLoading } = useQuery({ queryKey: ['lookup', collection], queryFn: () => api.get(`/lookup/${collection}`).then(unwrap), staleTime: 30_000 });
  const [q, setQ] = useState('');
  const chosen = value.map((v) => data.find((d) => d.value === v) || { value: v, label: v });
  const options = data.filter((d) => !value.includes(d.value) && (!q || d.label.toLowerCase().includes(q.toLowerCase()))).slice(0, 50);
  if (!multiple) {
    return (
      <select id={id} className="input" value={value[0] ?? ''} onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}>
        <option value="">{isLoading ? 'Loading…' : '— Choose —'}</option>
        {data.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
      </select>
    );
  }
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-2">
      <ul className="mb-2 flex flex-wrap gap-1.5">
        {chosen.map((c, i) => (
          <li key={c.value} className="flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-xs font-semibold text-brand-800">
            {c.label}{c.status && c.status !== 'published' && <em className="font-normal text-amber-700"> ({c.status})</em>}
            {i > 0 && <button type="button" className="px-1" aria-label={`Move ${c.label} earlier`} onClick={() => onChange(arrayMove(value, i, i - 1))}>↑</button>}
            <button type="button" className="grid h-5 w-5 place-items-center rounded-full hover:bg-brand-100" aria-label={`Remove ${c.label}`} onClick={() => onChange(value.filter((v) => v !== c.value))}><X size={12} /></button>
          </li>
        ))}
        {!chosen.length && <li className="text-xs text-slate-500">None selected</li>}
      </ul>
      <input id={id} className="input" placeholder={`Search ${collection}…`} value={q} onChange={(e) => setQ(e.target.value)} />
      {q !== '' || data.length < 25 ? (
        <ul className="mt-1 max-h-48 overflow-y-auto">
          {options.map((o) => <li key={o.value}><button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => { onChange([...value, o.value]); setQ(''); }}>{o.label}</button></li>)}
        </ul>
      ) : <p className="help">Type to search {data.length} items</p>}
    </div>
  );
}

function StringList({ value, onChange, label }) {
  return (
    <div className="space-y-2">
      {value.map((s, i) => (
        <div key={i} className="flex gap-2">
          <input className="input" value={s} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" className="btn btn-ghost btn-icon" disabled={i === 0} onClick={() => onChange(arrayMove(value, i, i - 1))} aria-label="Move up">↑</button>
          <button type="button" className="btn btn-ghost btn-icon text-red-600" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 size={15} /></button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange([...value, ''])}><Plus size={14} /> Add</button>
    </div>
  );
}

function ListItem({ id, title, children, open, onToggle, onRemove, onDuplicate, error }) {
  const s = useSortable({ id });
  return (
    <li ref={s.setNodeRef} style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }} className={cn('rounded-lg border bg-white', error ? 'border-red-300' : 'border-slate-200')}>
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button type="button" {...s.attributes} {...s.listeners} className="btn btn-ghost btn-icon cursor-grab" aria-label="Drag to reorder"><GripVertical size={16} /></button>
        <button type="button" className="flex flex-1 items-center gap-1.5 truncate text-left text-sm font-semibold" onClick={onToggle} aria-expanded={open}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{title}</button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onDuplicate} aria-label="Duplicate item"><Copy size={14} /></button>
        <button type="button" className="btn btn-ghost btn-icon text-red-600" onClick={onRemove} aria-label="Remove item"><Trash2 size={15} /></button>
      </div>
      {open && <div className="border-t border-slate-100 p-3">{children}</div>}
    </li>
  );
}

function ListField({ schema, value, onChange, path, errors, root }) {
  const item = norm(schema.items);
  const keys = useMemo(() => value.map((_, i) => `${path}-${i}`), [value.length, path]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(value.length <= 2 ? keys : []);
  useEffect(() => { if (value.length && open.length === 0 && value.length <= 2) setOpen(keys); }, [value.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const max = schema.maxItems;
  const titleOf = (v, i) => (schema.itemLabel && v?.[schema.itemLabel]) || v?.title || v?.label || v?.name || `${item.title || 'Item'} ${i + 1}`;
  return (
    <div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && onChange(arrayMove(value, keys.indexOf(active.id), keys.indexOf(over.id)))}>
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ul className="space-y-2">
            {value.map((v, i) => (
              <ListItem key={keys[i]} id={keys[i]} title={titleOf(v, i)} open={open.includes(keys[i])} error={Object.keys(errors).some((k) => k.startsWith(`${path}.${i}.`) || k.startsWith(`data.${path}.${i}.`))}
                onToggle={() => setOpen((o) => (o.includes(keys[i]) ? o.filter((x) => x !== keys[i]) : [...o, keys[i]]))}
                onRemove={() => onChange(value.filter((_, j) => j !== i))}
                onDuplicate={() => (!max || value.length < max) && onChange([...value.slice(0, i + 1), structuredClone(v), ...value.slice(i + 1)])}>
                {item.type === 'object' ? <SchemaForm schema={item} value={v} onChange={(nv) => onChange(value.map((x, j) => (j === i ? nv : x)))} errors={errors} pathPrefix={`${path}.${i}`} root={root} /> : null}
              </ListItem>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <button type="button" className="btn btn-secondary btn-sm mt-2" disabled={max && value.length >= max} onClick={() => { onChange([...value, defaultsFor(item)]); setOpen((o) => [...o, `${path}-${value.length}`]); }}>
        <Plus size={14} /> Add {(item.title || 'item').toLowerCase()}
      </button>
      {max && <span className="help ml-2">max {max}</span>}
    </div>
  );
}

/** SEO editor with live search-result preview and length guidance. */
function SeoPanel({ schema, value, onChange, errors, path, root }) {
  const title = value.title || root?.title || root?.name || '';
  const desc = value.description || root?.excerpt || root?.summary || '';
  const [adv, setAdv] = useState(false);
  const basic = ['title', 'description', 'focusKeyword', 'noindex'];
  const kw = (value.focusKeyword || '').toLowerCase().trim();
  const checks = kw ? [
    ['Keyword in SEO title', title.toLowerCase().includes(kw)],
    ['Keyword in meta description', desc.toLowerCase().includes(kw)],
  ] : [];
  return (
    <fieldset className="rounded-lg border border-slate-200 p-4">
      <legend className="px-1 text-sm font-bold text-ink">SEO</legend>
      <div className="mb-4 rounded-lg bg-slate-50 p-3" aria-label="Search result preview">
        <p className="text-xs text-slate-500">Google preview</p>
        <p className="truncate text-lg text-[#1a0dab]">{(title || 'Page title').slice(0, 65)}{title.length > 65 ? '…' : ''}</p>
        <p className="line-clamp-2 text-sm text-slate-600">{desc ? desc.slice(0, 160) : 'Add a meta description so you control how this page appears in search results.'}</p>
        <p className="mt-2 flex flex-wrap gap-3 text-xs">
          <span className={title.length > 60 || title.length < 30 ? 'text-amber-700' : 'text-emerald-700'}>Title {title.length}/60</span>
          <span className={!desc || desc.length > 160 || desc.length < 100 ? 'text-amber-700' : 'text-emerald-700'}>Description {desc.length}/160</span>
          {checks.map(([l, ok]) => <span key={l} className={ok ? 'text-emerald-700' : 'text-amber-700'}>{ok ? '✓' : '✗'} {l}</span>)}
          {value.noindex && <span className="font-semibold text-red-600">Hidden from search engines</span>}
        </p>
      </div>
      <SchemaForm schema={{ ...schema, properties: Object.fromEntries(Object.entries(schema.properties).filter(([k]) => basic.includes(k))) }} value={value} onChange={onChange} errors={errors} pathPrefix={path} root={root} />
      <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => setAdv(!adv)} aria-expanded={adv}>{adv ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Social sharing, canonical & schema</button>
      {adv && <div className="mt-3"><SchemaForm schema={{ ...schema, properties: Object.fromEntries(Object.entries(schema.properties).filter(([k]) => !basic.includes(k))) }} value={value} onChange={onChange} errors={errors} pathPrefix={path} root={root} /></div>}
    </fieldset>
  );
}
export { getIn };
