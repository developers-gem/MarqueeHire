'use client';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams, useBlocker } from '@/admin/lib/nav.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2, Send, Copy, Save, ArrowLeft, Check, X } from 'lucide-react';
import { quoteTotals } from '#shared/ops';
import { api, apiError, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { PageTitle, Spinner, StatusBadge, Pagination, Drawer, Modal, ErrorBox, EmptyState, formatEUR, formatDate, useToast, useConfirm, Tabs } from '../components/ui/index.jsx';

const euros = (c) => (c ? (c / 100).toFixed(2) : '');
const toCents = (v) => Math.round(Number(String(v).replace(',', '.') || 0) * 100);

// ---------------------------------------------------------------- quotes
export function Quotes() {
  const { can } = useAuth();
  const [sp] = useSearchParams();
  const [status, setStatus] = useState(sp.get('status') || '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const params = { status: status || undefined, q: q || undefined, page };
  const { data, isLoading } = useQuery({ queryKey: ['quotes', params], queryFn: () => api.get('/quotes', { params }).then((r) => r.data), placeholderData: (p) => p });
  return (
    <>
      <PageTitle title="Quotes" subtitle="Priced proposals for enquiries. Totals (VAT, discount, deposit) are always calculated by the server." actions={can('quotes.write') && <Link to="/quotes/new" className="btn btn-primary"><Plus size={16} /> New quote</Link>} />
      <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: '', label: 'All' }, ...['draft', 'sent', 'accepted', 'declined', 'expired'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))]} />
      <div className="relative my-4"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search quote number or title" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search quotes" /></div>
      {isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title="No quotes yet" message="Create one from an enquiry, or start a blank quote." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Quote</th><th className="table-th">Customer / enquiry</th><th className="table-th">Total</th><th className="table-th">Valid until</th><th className="table-th">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.data.map((x) => (
              <tr key={x.id} className="hover:bg-slate-50">
                <td className="table-td"><Link to={`/quotes/${x.id}`} className="font-semibold hover:text-brand-700">{x.title}</Link><p className="font-mono text-xs text-slate-500">{x.number}</p></td>
                <td className="table-td">{x.customer?.name || '—'}<p className="text-xs text-slate-500">{x.enquiry?.number}</p></td>
                <td className="table-td font-semibold">{formatEUR(x.totals?.totalCents)}</td>
                <td className="table-td">{x.validUntil ? formatDate(x.validUntil) : '—'}</td>
                <td className="table-td"><StatusBadge status={x.status} /></td>
              </tr>))}</tbody></table>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}
    </>
  );
}

const blank = { title: '', eventDate: '', validUntil: '', items: [{ description: '', qty: 1, unitPriceCents: 0, vatRate: 23 }], discountCents: 0, depositPct: 0, notes: '', internalNotes: '', terms: '' };

export function QuoteEditor() {
  const { id } = useParams();
  const isNew = id === 'new';
  const [sp] = useSearchParams();
  const { can } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, isLoading } = useQuery({ queryKey: ['quote', id], queryFn: () => api.get(`/quotes/${id}`).then(unwrap), enabled: !isNew });
  const customers = useQuery({ queryKey: ['lookup', 'customers'], queryFn: () => api.get('/lookup/customers').then(unwrap), enabled: isNew && can('customers.read') });
  const [v, setV] = useState(isNew ? { ...blank, customer: sp.get('customer') || '' } : null);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { if (data) { setV({ ...blank, ...data, notes: data.notes || '', internalNotes: data.internalNotes || '', terms: data.terms || '', eventDate: data.eventDate || '', validUntil: data.validUntil || '' }); setDirty(false); } }, [data]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => { if (blocker.state === 'blocked') confirm({ title: 'Leave without saving?', message: 'Your changes to this quote will be lost.', confirmLabel: 'Leave' }).then((ok) => (ok ? blocker.proceed() : blocker.reset())); }, [blocker, confirm]);
  const totals = useMemo(() => (v ? quoteTotals(v.items, v.discountCents, v.depositPct) : null), [v]);
  if (!v || (!isNew && isLoading)) return <Spinner />;
  const locked = ['accepted', 'declined'].includes(data?.status);
  const canWrite = can('quotes.write') && !locked;
  const set = (patch) => { setV({ ...v, ...patch }); setDirty(true); };
  const setItem = (i, patch) => set({ items: v.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const body = () => ({ title: v.title, eventDate: v.eventDate, validUntil: v.validUntil, items: v.items.map(({ description, qty, unitPriceCents, vatRate, product }) => ({ description, qty: Number(qty), unitPriceCents, vatRate: Number(vatRate), ...(product ? { product } : {}) })), discountCents: v.discountCents, depositPct: Number(v.depositPct), notes: v.notes, internalNotes: v.internalNotes, terms: v.terms, ...(isNew && v.customer ? { customer: v.customer } : {}) });
  const save = async () => {
    try {
      const r = isNew ? await api.post('/quotes', body()).then(unwrap) : await api.put(`/quotes/${id}`, body()).then(unwrap);
      setErr(null); setDirty(false); qc.invalidateQueries({ queryKey: ['quotes'] }); qc.setQueryData(['quote', r.id], r); toast('Quote saved');
      if (isNew) setTimeout(() => nav(`/quotes/${r.id}`, { replace: true }));
      return r;
    } catch (e) { setErr(apiError(e)); toast(apiError(e).message, 'error'); return null; }
  };
  const act = async (fn, msg) => { try { const r = await fn().then(unwrap); qc.setQueryData(['quote', id], r); qc.invalidateQueries({ queryKey: ['quotes'] }); toast(msg); } catch (e) { toast(apiError(e).message, 'error'); } };
  const f = err?.fields || {};
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Link to="/quotes" className="btn btn-ghost btn-icon" aria-label="Back to quotes"><ArrowLeft size={18} /></Link>
        <div className="mr-auto"><h1 className="text-xl font-bold">{v.title || 'New quote'}</h1><p className="flex items-center gap-2 text-xs text-slate-500">{data?.number && <span className="font-mono">{data.number}</span>}{data && <StatusBadge status={data.status} />}{data?.enquiry && <Link className="hover:text-brand-700" to={`/enquiries?open=${data.enquiry.id}`}>Enquiry {data.enquiry.number}</Link>}{data?.customer && <span>· {data.customer.name} &lt;{data.customer.email}&gt;</span>}</p></div>
        {canWrite && <button type="button" className="btn btn-secondary" disabled={!dirty && !isNew} onClick={save}><Save size={15} /> Save</button>}
        {!isNew && can('quotes.publish') && ['draft', 'sent', 'expired'].includes(data.status) && <button type="button" className="btn btn-primary" onClick={async () => { if (dirty && !(await save())) return; setSending(true); }}><Send size={15} /> {data.status === 'draft' ? 'Send to customer' : 'Resend'}</button>}
        {!isNew && can('quotes.write') && data.status === 'sent' && <><button type="button" className="btn btn-success" onClick={() => act(() => api.post(`/quotes/${id}/status`, { status: 'accepted' }), 'Quote accepted — enquiry marked won')}><Check size={15} /> Accepted</button><button type="button" className="btn btn-ghost text-red-600" onClick={() => act(() => api.post(`/quotes/${id}/status`, { status: 'declined' }), 'Quote marked declined')}><X size={15} /> Declined</button></>}
        {!isNew && can('quotes.write') && <button type="button" className="btn btn-ghost" onClick={async () => { const r = await api.post(`/quotes/${id}/duplicate`).then(unwrap); nav(`/quotes/${r.id}`); toast('Revision created'); }}><Copy size={15} /> Revise</button>}
        {!isNew && can('quotes.delete') && ['draft', 'declined', 'expired'].includes(data.status) && <button type="button" className="btn btn-ghost btn-icon text-red-600" aria-label="Delete quote" onClick={async () => { if (await confirm({ title: `Delete quote ${data.number}?`, danger: true, confirmLabel: 'Delete' })) { await api.delete(`/quotes/${id}`); setDirty(false); toast('Quote deleted'); setTimeout(() => nav('/quotes')); } }}><Trash2 size={15} /></button>}
      </div>
      {locked && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">This quote was {data.status} and can no longer be edited. Use “Revise” to create a new version.</p>}
      {data?.status === 'sent' && dirty && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Saving changes to a sent quote returns it to draft — send it again so the customer gets the new price.</p>}
      {err && !Object.keys(f).length && <ErrorBox error={err} />}
      <fieldset disabled={!canWrite} className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="card grid gap-3 p-5 sm:grid-cols-3">
            <label className="block sm:col-span-3"><span className="label">Title</span><input className="input" value={v.title} onChange={(e) => set({ title: e.target.value })} aria-invalid={f.title ? 'true' : undefined} />{f.title && <span className="error">{f.title}</span>}</label>
            {isNew && can('customers.read') && <label className="block sm:col-span-3"><span className="label">Customer</span><select className="input" value={v.customer || ''} onChange={(e) => set({ customer: e.target.value })}><option value="">— none —</option>{customers.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>}
            <label className="block"><span className="label">Event date</span><input type="date" className="input" value={v.eventDate} onChange={(e) => set({ eventDate: e.target.value })} /></label>
            <label className="block"><span className="label">Valid until</span><input type="date" className="input" value={v.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /><span className="help">Default: 30 days</span></label>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px]"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Description</th><th className="table-th w-20">Qty</th><th className="table-th w-32">Unit € ex VAT</th><th className="table-th w-20">VAT %</th><th className="table-th w-28 text-right">Line</th><th className="table-th w-10"><span className="sr-only">Remove</span></th></tr></thead>
              <tbody className="divide-y divide-slate-100">{v.items.map((it, i) => (
                <tr key={i}>
                  <td className="table-td"><input className="input" value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} aria-label={`Line ${i + 1} description`} aria-invalid={f[`items.${i}.description`] ? 'true' : undefined} /></td>
                  <td className="table-td"><input type="number" min="0" step="any" className="input" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} aria-label={`Line ${i + 1} quantity`} /></td>
                  <td className="table-td"><input inputMode="decimal" className="input" defaultValue={euros(it.unitPriceCents)} key={`${i}-${it.unitPriceCents}`} onBlur={(e) => setItem(i, { unitPriceCents: toCents(e.target.value) })} aria-label={`Line ${i + 1} unit price`} /></td>
                  <td className="table-td"><select className="input" value={it.vatRate} onChange={(e) => setItem(i, { vatRate: Number(e.target.value) })} aria-label={`Line ${i + 1} VAT rate`}>{[23, 13.5, 9, 0].map((r) => <option key={r} value={r}>{r}</option>)}</select></td>
                  <td className="table-td text-right">{formatEUR(Math.round(Number(it.qty || 0) * (it.unitPriceCents || 0)))}</td>
                  <td className="table-td"><button type="button" className="btn btn-ghost btn-icon text-red-600" aria-label={`Remove line ${i + 1}`} disabled={v.items.length === 1} onClick={() => set({ items: v.items.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></td>
                </tr>))}</tbody></table>
            <div className="p-3"><button type="button" className="btn btn-secondary btn-sm" onClick={() => set({ items: [...v.items, { description: '', qty: 1, unitPriceCents: 0, vatRate: 23 }] })}><Plus size={14} /> Add line</button>{f.items && <span className="error ml-2">{f.items}</span>}</div>
          </div>
          <div className="card grid gap-3 p-5">
            <label className="block"><span className="label">Notes to customer</span><textarea rows={3} className="input" value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
            <label className="block"><span className="label">Terms</span><textarea rows={3} className="input" value={v.terms} onChange={(e) => set({ terms: e.target.value })} /></label>
            <label className="block"><span className="label">Internal notes (never sent)</span><textarea rows={2} className="input" value={v.internalNotes} onChange={(e) => set({ internalNotes: e.target.value })} /></label>
          </div>
        </div>
        <aside className="card self-start p-5 xl:sticky xl:top-20" aria-label="Totals">
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatEUR(totals.subtotalCents)}</dd></div>
            <div className="flex items-center justify-between gap-2"><dt><label htmlFor="q-disc">Discount</label></dt><dd><input id="q-disc" inputMode="decimal" className="input w-28 text-right" defaultValue={euros(v.discountCents)} key={`d-${v.discountCents}`} onBlur={(e) => set({ discountCents: toCents(e.target.value) })} /></dd></div>
            <div className="flex justify-between"><dt>Net</dt><dd>{formatEUR(totals.netCents)}</dd></div>
            {Object.entries(totals.vatByRate).map(([r, c]) => <div key={r} className="flex justify-between text-slate-600"><dt>VAT @ {r}%</dt><dd>{formatEUR(c)}</dd></div>)}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold"><dt>Total</dt><dd>{formatEUR(totals.totalCents)}</dd></div>
            <div className="flex items-center justify-between gap-2"><dt><label htmlFor="q-dep">Deposit %</label></dt><dd><input id="q-dep" type="number" min="0" max="100" className="input w-20 text-right" value={v.depositPct} onChange={(e) => set({ depositPct: e.target.value })} /></dd></div>
            {totals.depositCents > 0 && <div className="flex justify-between text-slate-600"><dt>Deposit due</dt><dd>{formatEUR(totals.depositCents)}</dd></div>}
          </dl>
          {data?.statusHistory?.length > 0 && <div className="mt-5"><p className="label">History</p><ol className="space-y-1 text-xs text-slate-600">{data.statusHistory.map((h, i) => <li key={i}>{formatDate(h.at, true)} — <b>{h.status}</b> {h.by && `by ${h.by}`}{h.note && ` · “${h.note}”`}</li>)}</ol></div>}
        </aside>
      </fieldset>
      <Modal open={sending} onClose={() => setSending(false)} title={`Send ${data?.number}`} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setSending(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={async () => { await act(() => api.post(`/quotes/${id}/send`, { message: message || undefined }), 'Quote emailed to the customer'); setSending(false); setMessage(''); }}>Send quote</button></>}>
        <p className="mb-3 text-sm">The customer receives the quote ({formatEUR(totals.totalCents)}) by email. The linked enquiry moves to “quoted”.</p>
        <label className="block"><span className="label">Personal message (optional)</span><textarea rows={4} className="input" value={message} onChange={(e) => setMessage(e.target.value)} /></label>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- customers
function CustomerForm({ customer, onDone, onCancel }) {
  const [v, setV] = useState(customer ? { ...customer, address: customer.address || {}, tags: customer.tags || [] } : { name: '', email: '', phone: '', company: '', address: {}, tags: [], marketingConsent: false, notes: '' });
  const [err, setErr] = useState(null);
  const f = err?.fields || {};
  const submit = async () => {
    const { name, email, phone, company, address, tags, marketingConsent, notes } = v;
    const body = { name, email, phone: phone || '', company: company || '', address, tags, marketingConsent: Boolean(marketingConsent), notes: notes || '' };
    try { const r = customer ? await api.put(`/customers/${customer.id}`, body).then(unwrap) : await api.post('/customers', body).then(unwrap); onDone(r); } catch (e) { setErr(apiError(e)); }
  };
  const inp = (k, lab, props) => <label className="block text-sm"><span className="label">{lab}</span><input className="input" value={v[k] || ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} aria-invalid={f[k] ? 'true' : undefined} {...props} />{f[k] && <span className="error">{f[k]}</span>}</label>;
  const addr = (k, lab) => <label className="block text-sm"><span className="label">{lab}</span><input className="input" value={v.address[k] || ''} onChange={(e) => setV({ ...v, address: { ...v.address, [k]: e.target.value } })} />{f[`address.${k}`] && <span className="error">{f[`address.${k}`]}</span>}</label>;
  return (
    <div className="space-y-3">
      {err && !Object.keys(f).length && <ErrorBox error={err} />}
      <div className="grid gap-3 sm:grid-cols-2">{inp('name', 'Name')}{inp('email', 'Email', { type: 'email' })}{inp('phone', 'Phone', { type: 'tel' })}{inp('company', 'Company')}{addr('line1', 'Address line 1')}{addr('line2', 'Address line 2')}{addr('town', 'Town')}{addr('county', 'County')}{addr('eircode', 'Eircode')}
        <label className="block text-sm"><span className="label">Tags (comma separated)</span><input className="input" value={v.tags.join(', ')} onChange={(e) => setV({ ...v, tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></label></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(v.marketingConsent)} onChange={(e) => setV({ ...v, marketingConsent: e.target.checked })} /> Agreed to marketing emails</label>
      <label className="block text-sm"><span className="label">Notes</span><textarea rows={3} className="input" value={v.notes || ''} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
      <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button><button type="button" className="btn btn-primary" onClick={submit}>{customer ? 'Save customer' : 'Create customer'}</button></div>
    </div>
  );
}

export function Customers() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const open = sp.get('open');
  const params = { q: q || undefined, page, sort: '-stats.lastActivityAt' };
  const { data, isLoading } = useQuery({ queryKey: ['customers', params], queryFn: () => api.get('/customers', { params }).then((r) => r.data), placeholderData: (p) => p });
  const detail = useQuery({ queryKey: ['customer', open], queryFn: () => api.get(`/customers/${open}`).then(unwrap), enabled: Boolean(open) });
  const c = detail.data;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['customers'] }); qc.invalidateQueries({ queryKey: ['customer', open] }); };
  const section = (title, rows, render) => <div><p className="label">{title} ({rows.length})</p>{rows.length ? <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">{rows.map(render)}</ul> : <p className="text-sm text-slate-500">None.</p>}</div>;
  return (
    <>
      <PageTitle title="Customers" subtitle="Everyone who has enquired, ordered or been quoted — one record per email address." actions={can('customers.write') && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Add customer</button>} />
      <div className="relative mb-4"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search name, email, phone or company" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search customers" /></div>
      {isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title="No customers yet" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Customer</th><th className="table-th">Phone</th><th className="table-th">Enquiries</th><th className="table-th">Quotes</th><th className="table-th">Orders</th><th className="table-th">Last activity</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.data.map((x) => (
              <tr key={x.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSp({ open: x.id })}>
                <td className="table-td"><button type="button" className="text-left font-semibold hover:text-brand-700" onClick={() => setSp({ open: x.id })}>{x.name}</button><p className="text-xs text-slate-500">{x.email}{x.company ? ` · ${x.company}` : ''}</p></td>
                <td className="table-td">{x.phone || '—'}</td><td className="table-td">{x.stats?.enquiries || 0}</td><td className="table-td">{x.stats?.quotes || 0}</td><td className="table-td">{x.stats?.orders || 0}</td>
                <td className="table-td text-slate-500">{formatDate(x.stats?.lastActivityAt || x.createdAt)}</td>
              </tr>))}</tbody></table>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}
      <Drawer open={Boolean(open)} onClose={() => setSp({})} title={c ? c.name : 'Customer'} width="max-w-2xl">
        {!c ? <Spinner /> : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
              <div><p><a className="text-brand-700" href={`mailto:${c.email}`}>{c.email}</a>{c.phone && <> · <a href={`tel:${c.phone}`}>{c.phone}</a></>}</p><p className="text-slate-500">{[c.company, c.address?.line1, c.address?.town, c.address?.county && `Co. ${c.address.county}`, c.address?.eircode].filter(Boolean).join(', ')}</p>{c.tags?.length > 0 && <p className="mt-1 flex gap-1">{c.tags.map((t) => <span key={t} className="badge bg-slate-100">{t}</span>)}</p>}</div>
              <div className="flex gap-2">{can('customers.write') && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(c)}>Edit</button>}{can('quotes.write') && <Link className="btn btn-primary btn-sm" to={`/quotes/new?customer=${c.id}`}>New quote</Link>}</div>
            </div>
            {c.notes && <p className="rounded-lg bg-amber-50 p-3 text-sm whitespace-pre-wrap">{c.notes}</p>}
            {section('Enquiries', c.enquiries, (e) => <li key={e.id}><Link className="flex justify-between gap-2 px-3 py-2 hover:bg-slate-50" to={`/enquiries?open=${e.id}`}><span><span className="font-mono text-xs">{e.number}</span> {e.eventType || e.source}</span><span className="flex items-center gap-2 text-xs text-slate-500">{formatDate(e.createdAt)}<StatusBadge status={e.status} /></span></Link></li>)}
            {section('Quotes', c.quotes, (x) => <li key={x.id}><Link className="flex justify-between gap-2 px-3 py-2 hover:bg-slate-50" to={`/quotes/${x.id}`}><span><span className="font-mono text-xs">{x.number}</span> {x.title}</span><span className="flex items-center gap-2">{formatEUR(x.totals?.totalCents)}<StatusBadge status={x.status} /></span></Link></li>)}
            {section('Orders', c.orders, (o) => <li key={o.id}><Link className="flex justify-between gap-2 px-3 py-2 hover:bg-slate-50" to={`/orders?open=${o.id}`}><span className="font-mono text-xs">{o.number}</span><span className="flex items-center gap-2">{o.hireDate} · {formatEUR(o.totals?.total)}<StatusBadge status={o.status} /></span></Link></li>)}
            {section('Payments', c.payments, (p) => <li key={p.id} className="flex justify-between px-3 py-2"><span className="font-mono text-xs">{p.reference}</span><span className="flex items-center gap-2">{formatEUR(p.amountCents)}<StatusBadge status={p.status} /></span></li>)}
            {can('customers.delete') && <button type="button" className="btn btn-ghost text-red-600" onClick={async () => { if (await confirm({ title: `Delete ${c.name}?`, message: 'GDPR erasure: the customer record and their enquiries are deleted. Customers with orders must be kept for accounting.', danger: true, confirmLabel: 'Delete customer and enquiries' })) { try { await api.delete(`/customers/${c.id}`, { params: { withEnquiries: 'true' } }); setSp({}); refresh(); toast('Customer deleted'); } catch (e) { toast(apiError(e).message, 'error'); } } }}><Trash2 size={14} /> Delete (GDPR erasure)</button>}
          </div>
        )}
      </Drawer>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add customer' : `Edit ${editing?.name}`} size="lg">
        {editing && <CustomerForm customer={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onDone={(r) => { setEditing(null); refresh(); toast('Customer saved'); if (editing === 'new') setSp({ open: r.id }); }} />}
      </Modal>
    </>
  );
}
