'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Loader2, X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

export const cn = clsx;

export function Spinner({ label = 'Loading…', className }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 py-10 text-sm text-slate-500', className)}>
      <Loader2 className="animate-spin text-brand-600" size={18} /> {label}
    </div>
  );
}

export function PageTitle({ title, subtitle, actions, back }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back}
        <h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const STATUS = {
  published: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200', draft: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
  scheduled: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200', unpublished: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200', archived: 'bg-slate-100 text-slate-500',
  closed: 'bg-slate-100 text-slate-500', new: 'bg-brand-50 text-brand-700 ring-1 ring-brand-200', contacted: 'bg-sky-50 text-sky-700', quoted: 'bg-indigo-50 text-indigo-700',
  won: 'bg-emerald-50 text-emerald-700', lost: 'bg-slate-100 text-slate-500', spam: 'bg-red-50 text-red-600',
  pending_confirmation: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200', confirmed: 'bg-emerald-50 text-emerald-700', unavailable: 'bg-red-50 text-red-600',
  ready: 'bg-sky-50 text-sky-700', out: 'bg-indigo-50 text-indigo-700', returned: 'bg-slate-100 text-slate-600', cancelled: 'bg-red-50 text-red-600',
  succeeded: 'bg-emerald-50 text-emerald-700', pending: 'bg-amber-50 text-amber-700', failed: 'bg-red-50 text-red-600', created: 'bg-slate-100 text-slate-600',
  active: 'bg-emerald-50 text-emerald-700', disabled: 'bg-slate-100 text-slate-500', true: 'bg-emerald-50 text-emerald-700', false: 'bg-slate-100 text-slate-500',
};
export function StatusBadge({ status, label }) {
  if (status === undefined || status === null || status === '') return null;
  return <span className={cn('badge', STATUS[String(status)] || 'bg-slate-100 text-slate-600')}>{label || String(status).replace(/_/g, ' ')}</span>;
}

export function EmptyState({ title, text, action, icon: I }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      {I && <I className="mb-3 text-slate-300" size={40} />}
      <p className="font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-md text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, title = 'Something went wrong' }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" />
      <div><p className="font-semibold">{title}</p><p>{error.message || String(error)}</p>
        {error.details?.length > 0 && Object.keys(error.fields || {}).length === 0 && <ul className="mt-1 list-disc pl-5 text-xs">{error.details.slice(0, 6).map((d, i) => <li key={i}>{d.path ? `${d.path}: ` : ''}{d.message}</li>)}</ul>}
      </div>
    </div>
  );
}

function useFocusTrap(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const el = ref.current;
    el?.querySelector('input,select,textarea,button:not([data-close])')?.focus?.() || el?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key !== 'Tab' || !el) return;
      const f = [...el.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,[tabindex="0"]')].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open, onClose]);
  return ref;
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const ref = useFocusTrap(open, onClose);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 pt-[6vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cn('card w-full shadow-2xl', w)}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-bold">{title}</h2>
          <button type="button" data-close className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, children, footer, width = 'max-w-xl' }) {
  const ref = useFocusTrap(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cn('flex h-full w-full flex-col bg-white shadow-2xl', width)}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="truncate text-base font-bold">{title}</h2>
          <button type="button" data-close className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

const ConfirmCtx = createContext(null);
const ToastCtx = createContext(null);

export function UiProvider({ children }) {
  const [confirmState, setConfirm] = useState(null);
  const [toasts, setToasts] = useState([]);
  const confirm = useCallback((opts) => new Promise((resolve) => setConfirm({ ...opts, resolve })), []);
  const toast = useCallback((message, tone = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3500);
  }, []);
  const close = (v) => { confirmState?.resolve(v); setConfirm(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      <ToastCtx.Provider value={toast}>
        {children}
        <Modal open={Boolean(confirmState)} onClose={() => close(false)} title={confirmState?.title || 'Are you sure?'} size="sm"
          footer={<><button type="button" className="btn btn-secondary" onClick={() => close(false)}>Cancel</button><button type="button" className={cn('btn', confirmState?.danger ? 'btn-danger' : 'btn-primary')} onClick={() => close(true)}>{confirmState?.confirmLabel || 'Confirm'}</button></>}>
          <p className="text-sm">{confirmState?.message}</p>
        </Modal>
        <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-80 flex-col gap-2" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} className={cn('pointer-events-auto flex gap-2 rounded-lg px-4 py-3 text-sm font-medium shadow-lg', t.tone === 'error' ? 'bg-red-600 text-white' : t.tone === 'info' ? 'bg-slate-800 text-white' : 'bg-emerald-600 text-white')}>
              {t.tone === 'error' ? <AlertTriangle size={18} /> : t.tone === 'info' ? <Info size={18} /> : <CheckCircle2 size={18} />}<span>{t.message}</span>
            </div>
          ))}
        </div>
      </ToastCtx.Provider>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);
export const useToast = () => useContext(ToastCtx);

export function Pagination({ page, pages, onPage }) {
  if (!pages || pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm">
      <span className="text-slate-500">Page {page} of {pages}</span>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-slate-200 [scrollbar-width:thin]">
      {tabs.map((t) => (
        <button key={t.value} type="button" role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap transition', value === t.value ? 'border-brand-700 text-brand-700' : 'border-transparent text-slate-500 hover:text-ink')}>
          {t.label}{t.count != null && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const formatEUR = (c) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format((c || 0) / 100);
export const formatDate = (d, time = false) => (d ? new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(new Date(d)) : '—');
export const formatBytes = (b) => (!b ? '—' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
export const thumb = (m, w = 320) => (!m?.src ? null : m.src.includes('res.cloudinary.com') ? m.src.replace('/upload/', `/upload/c_limit,w_${w},f_auto,q_auto/`) : m.provider === 'local' && m.kind === 'image' ? `${m.src}?w=${w}` : m.src);

export function MediaThumb({ media, className, size = 320 }) {
  if (!media) return <div className={cn('bg-slate-100', className)} />;
  if (media.kind === 'image') return <img src={thumb(media, size)} alt={media.alt || ''} loading="lazy" className={cn('bg-slate-100 object-cover', className)} />;
  return <div className={cn('grid place-items-center bg-slate-800 text-xs font-semibold text-white uppercase', className)}>{media.kind === 'document' ? 'PDF' : 'Video'}</div>;
}
