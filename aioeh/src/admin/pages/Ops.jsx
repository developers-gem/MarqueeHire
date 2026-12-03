'use client';
import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from '@/admin/lib/nav.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Search, Trash2, Send, Plus, CalendarClock, Mail, Phone, FileText } from 'lucide-react';
import { api, apiError, unwrap } from '../lib/api.js';
import { OrderPaymentPanel } from './PaymentsAdmin.jsx';
import { useAuth } from '../lib/auth.jsx';
import { PageTitle, Spinner, StatusBadge, Pagination, Drawer, Modal, ErrorBox, EmptyState, formatEUR, formatDate, useToast, useConfirm, Tabs, cn } from '../components/ui/index.jsx';

const ENQ = ['new', 'contacted', 'quoted', 'won', 'lost', 'spam', 'archived'];
const EVENT_TYPES = ['Wedding', 'Party / celebration', 'Corporate event', 'Festival / show', 'Long term hire', 'Other'];
const label = (k) => k.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

function Notes({ notes = [], onAdd, canWrite }) {
  const [text, setText] = useState('');
  return (
    <div>
      <p className="label">Internal notes</p>
      <ul className="mb-2 space-y-2">{notes.map((n, i) => <li key={i} className="rounded-lg bg-slate-50 p-2.5 text-sm"><p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-xs text-slate-500">{n.byName} · {formatDate(n.at, true)}</p></li>)}{!notes.length && <li className="text-sm text-slate-500">No notes yet.</li>}</ul>
      {canWrite && <div className="flex gap-2"><textarea rows={2} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note…" aria-label="New note" /><button type="button" className="btn btn-secondary self-end" aria-label="Add note" disabled={!text.trim()} onClick={async () => { await onAdd(text); setText(''); }}><Send size={14} /></button></div>}
    </div>
  );
}

function FollowUps({ e, canWrite, onChange }) {
  const toast = useToast();
  const [due, setDue] = useState(day(new Date(Date.now() + 2 * 86400_000)));
  const [note, setNote] = useState('');
  const today = day(new Date());
  const add = async () => { try { await api.post(`/enquiries/${e.id}/follow-ups`, { dueAt: due, note: note || undefined }); setNote(''); onChange(); } catch (x) { toast(apiError(x).message, 'error'); } };
  const toggle = async (f) => { await api.patch(`/enquiries/${e.id}/follow-ups/${f.id}`, { done: !f.done }); onChange(); };
  return (
    <div>
      <p className="label flex items-center gap-1.5"><CalendarClock size={14} /> Follow-ups</p>
      <ul className="mb-2 space-y-1.5">{e.followUps.map((f) => (
        <li key={f.id} className={cn('flex items-start gap-2 rounded-lg border p-2 text-sm', f.done ? 'border-slate-100 text-slate-400' : day(f.dueAt) < today ? 'border-red-200 bg-red-50' : 'border-slate-200')}>
          <input type="checkbox" className="mt-1" checked={f.done} disabled={!canWrite} onChange={() => toggle(f)} aria-label={`Mark follow-up on ${day(f.dueAt)} done`} />
          <span className="flex-1"><b className={f.done ? 'line-through' : ''}>{formatDate(f.dueAt)}</b>{!f.done && day(f.dueAt) < today && <span className="ml-1 text-xs font-semibold text-red-600">overdue</span>}{f.note && <span> — {f.note}</span>}<span className="block text-xs text-slate-500">{f.assignee?.name ? `for ${f.assignee.name}` : ''}{f.done ? ` · done by ${f.doneBy}` : ''}</span></span>
        </li>))}{!e.followUps.length && <li className="text-sm text-slate-500">No follow-ups scheduled.</li>}</ul>
      {canWrite && <div className="flex flex-wrap gap-2"><input type="date" className="input w-auto" value={due} min={today} onChange={(x) => setDue(x.target.value)} aria-label="Follow-up date" /><input className="input min-w-40 flex-1" placeholder="What to do (optional)" value={note} onChange={(x) => setNote(x.target.value)} aria-label="Follow-up note" /><button type="button" className="btn btn-secondary" onClick={add}><Plus size={14} /> Schedule</button></div>}
    </div>
  );
}

function History({ items = [] }) {
  return (
    <ol className="relative space-y-3 border-l border-slate-200 pl-4">
      {[...items].reverse().map((h, i) => <li key={i} className="text-sm"><span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand-600" /><p>{h.summary}</p><p className="text-xs text-slate-500">{h.byName || 'System'} · {formatDate(h.at, true)}</p></li>)}
    </ol>
  );
}

function NewEnquiry({ onDone, onCancel }) {
  const [v, setV] = useState({ name: '', email: '', phone: '', source: 'phone', eventType: '', eventLocation: '', eventDate: '', guestCount: '', marqueeRequirements: '', additionalRequirements: '', message: '' });
  const [err, setErr] = useState(null);
  const f = err?.fields || {};
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const submit = async () => { try { const body = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')); const r = await api.post('/enquiries/manual', body).then(unwrap); onDone(r.id); } catch (e) { setErr(apiError(e)); } };
  const field = (k, lab, props = {}) => <label className="block text-sm"><span className="label">{lab}</span><input className="input" value={v[k]} onChange={set(k)} aria-invalid={f[k] ? 'true' : undefined} {...props} />{f[k] && <span className="error">{f[k]}</span>}</label>;
  return (
    <div className="space-y-3">
      {err && !Object.keys(f).length && <ErrorBox error={err} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('name', 'Name *')}
        <label className="block text-sm"><span className="label">Received by</span><select className="input" value={v.source} onChange={set('source')}>{['phone', 'email', 'walk-in'].map((x) => <option key={x}>{x}</option>)}</select></label>
        {field('email', 'Email', { type: 'email' })}{field('phone', 'Phone', { type: 'tel' })}
        <label className="block text-sm"><span className="label">Event type</span><select className="input" value={v.eventType} onChange={set('eventType')}><option value="">—</option>{EVENT_TYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
        {field('eventLocation', 'Event location')}{field('eventDate', 'Event date', { type: 'date' })}{field('guestCount', 'Guests', { type: 'number', min: 1 })}
      </div>
      <label className="block text-sm"><span className="label">Marquee requirements</span><textarea rows={2} className="input" value={v.marqueeRequirements} onChange={set('marqueeRequirements')} /></label>
      <label className="block text-sm"><span className="label">Additional requirements</span><textarea rows={2} className="input" value={v.additionalRequirements} onChange={set('additionalRequirements')} /></label>
      <label className="block text-sm"><span className="label">Message / call notes</span><textarea rows={3} className="input" value={v.message} onChange={set('message')} /></label>
      <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button><button type="button" className="btn btn-primary" onClick={submit}>Log enquiry</button></div>
    </div>
  );
}

export function Enquiries() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [assignee, setAssignee] = useState('');
  const [followUp, setFollowUp] = useState(sp.get('followUp') || '');
  const [eventType, setEventType] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState('details');
  const open = sp.get('open');
  const filters = { status: status || undefined, q: q || undefined, assignee: assignee || undefined, followUp: followUp || undefined, eventType: eventType || undefined };
  const params = { ...filters, page };
  const { data, isLoading } = useQuery({ queryKey: ['enquiries', params], queryFn: () => api.get('/enquiries', { params }).then((r) => r.data), placeholderData: (p) => p });
  const detail = useQuery({ queryKey: ['enquiry', open], queryFn: () => api.get(`/enquiries/${open}`).then(unwrap), enabled: Boolean(open) });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get('/users/staff').then(unwrap) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['enquiries'] }); qc.invalidateQueries({ queryKey: ['enquiry', open] }); };
  const patch = async (body) => { try { await api.patch(`/enquiries/${open}`, body); refresh(); toast('Enquiry updated'); } catch (e) { toast(apiError(e).message, 'error'); } };
  const e = detail.data;
  const counts = data?.meta.byStatus || {};
  const canWrite = can('enquiries.write');
  const exportCsv = async () => {
    try {
      const r = await api.get('/enquiries/export.csv', { params: filters, responseType: 'blob' });
      const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = `enquiries-${day(new Date())}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch (x) { toast(x?.response?.status === 403 ? 'Exporting needs enquiries and customers access' : 'Export failed', 'error'); }
  };
  const quote = async () => { try { const r = await api.post('/quotes/from-enquiry', { enquiry: open }).then(unwrap); nav(`/quotes/${r.id}`); } catch (x) { toast(apiError(x).message, 'error'); } };
  return (
    <>
      <PageTitle title="Enquiries" subtitle="Estimate requests, contact messages and job applications — assign them, track follow-ups and turn them into quotes." actions={<>
        {canWrite && <button type="button" className="btn btn-secondary" onClick={() => setCreating(true)}><Plus size={15} /> Log enquiry</button>}
        <button type="button" className="btn btn-secondary" onClick={exportCsv}><Download size={15} /> Export CSV</button></>} />
      <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: '', label: 'Open' }, ...ENQ.map((s) => ({ value: s, label: label(s), count: counts[s] || 0 }))]} />
      <div className="my-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search number, name, email, phone, location, message…" value={q} onChange={(ev) => { setQ(ev.target.value); setPage(1); }} aria-label="Search enquiries" /></div>
        <select className="input w-auto" value={assignee} onChange={(ev) => { setAssignee(ev.target.value); setPage(1); }} aria-label="Assigned to"><option value="">Anyone</option><option value="me">Assigned to me</option><option value="unassigned">Unassigned</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <select className="input w-auto" value={followUp} onChange={(ev) => { setFollowUp(ev.target.value); setPage(1); }} aria-label="Follow-ups"><option value="">Any follow-up</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="due">Due or overdue</option><option value="week">Due this week</option></select>
        <select className="input w-auto" value={eventType} onChange={(ev) => { setEventType(ev.target.value); setPage(1); }} aria-label="Event type"><option value="">All events</option>{EVENT_TYPES.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      {data?.meta.followUpsDue > 0 && !followUp && <button type="button" onClick={() => setFollowUp('due')} className="mb-3 flex w-full items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-left text-sm text-amber-800"><CalendarClock size={16} /> {data.meta.followUpsDue} follow-up{data.meta.followUpsDue > 1 ? 's' : ''} due — show them</button>}
      {isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title="No enquiries" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Enquiry</th><th className="table-th">Event</th><th className="table-th">Assigned</th><th className="table-th">Follow-up</th><th className="table-th">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.data.map((s) => (
              <tr key={s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSp({ open: s.id })}>
                <td className="table-td"><button type="button" className="text-left font-semibold hover:text-brand-700" onClick={() => setSp({ open: s.id })}>{s.name}</button><p className="text-xs text-slate-500"><span className="font-mono">{s.number}</span> · {formatDate(s.createdAt, true)} · {s.source}</p></td>
                <td className="table-td">{[s.eventType, s.guestCount && `${s.guestCount} guests`, s.eventDate && formatDate(s.eventDate)].filter(Boolean).join(' · ') || '—'}<p className="text-xs text-slate-500">{s.eventLocation}</p></td>
                <td className="table-td">{s.assignee?.name || <span className="text-slate-400">—</span>}</td>
                <td className="table-td">{s.nextFollowUpAt ? <span className={day(s.nextFollowUpAt) < day(new Date()) ? 'font-semibold text-red-600' : ''}>{formatDate(s.nextFollowUpAt)}</span> : '—'}</td>
                <td className="table-td"><StatusBadge status={s.status} /></td>
              </tr>))}</tbody></table>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="Log an enquiry" size="lg">
        {creating && <NewEnquiry onCancel={() => setCreating(false)} onDone={(id) => { setCreating(false); refresh(); setSp({ open: id }); toast('Enquiry logged'); }} />}
      </Modal>
      <Drawer open={Boolean(open)} onClose={() => { setSp({}); setTab('details'); }} title={e ? `${e.number} — ${e.name}` : 'Enquiry'} width="max-w-2xl">
        {!e ? <Spinner /> : (
          <div className="space-y-5">
            <fieldset disabled={!canWrite} className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm"><span className="label">Status</span><select className="input" value={e.status} onChange={(ev) => patch({ status: ev.target.value })}>{ENQ.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></label>
              <label className="text-sm"><span className="label">Assigned to</span><select className="input" value={e.assignee?.id || ''} onChange={(ev) => patch({ assignee: ev.target.value || null })}><option value="">Unassigned</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="text-sm"><span className="label">AIO reference</span><input className="input" defaultValue={e.aioReference || ''} key={`ref-${e.id}`} onBlur={(ev) => ev.target.value !== (e.aioReference || '') && patch({ aioReference: ev.target.value })} placeholder="AIO…" /></label>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              {e.email && <a className="btn btn-secondary btn-sm" href={`mailto:${e.email}?subject=${encodeURIComponent(`Your enquiry ${e.number} — All in One Event Hire`)}`}><Mail size={14} /> Email</a>}
              {e.phone && <a className="btn btn-secondary btn-sm" href={`tel:${e.phone.replace(/\s+/g, '')}`}><Phone size={14} /> Call</a>}
              {can('quotes.write') && <button type="button" className="btn btn-primary btn-sm" onClick={quote}><FileText size={14} /> Create quote</button>}
              {e.customer && can('customers.read') && <Link className="btn btn-ghost btn-sm" to={`/customers?open=${e.customer.id}`}>Customer record ({e.customer.stats?.enquiries || 1} enquiries)</Link>}
            </div>
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'details', label: 'Details' }, { value: 'activity', label: 'Notes & follow-ups', count: e.followUps.filter((f) => !f.done).length }, { value: 'history', label: 'History', count: e.history.length }, { value: 'quotes', label: 'Quotes', count: e.quotes.length }]} />
            {tab === 'details' && (
              <>
                <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200">{[
                  ['Name', e.name], ['Email', e.email], ['Phone', e.phone], ['Event type', e.eventType], ['Event location', [e.eventLocation, e.eircode].filter(Boolean).join(' ')], ['Event date', e.eventDate && formatDate(e.eventDate)],
                  ['Guests', e.guestCount], ['Marquee requirements', e.marqueeRequirements], ['Additional requirements', e.additionalRequirements], ['Message', e.message],
                  ...Object.entries(e.data || {}).filter(([k]) => !['name', 'email', 'phone', 'eventType', 'venue', 'eventDate', 'guests', 'marqueeRequirements', 'additionalRequirements', 'message', 'consent', 'eircode', 'eventLocation', 'guestCount'].includes(k)).map(([k, v]) => [label(k), typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)]),
                ].filter(([, v]) => v != null && v !== '').map(([k, v]) => <div key={k} className="grid grid-cols-[150px_1fr] gap-3 px-3 py-2 text-sm"><dt className="text-slate-500">{k}</dt><dd className="break-words whitespace-pre-wrap">{v}</dd></div>)}</dl>
                <p className="text-xs text-slate-500">Received {formatDate(e.createdAt, true)} via {e.formKey ? `${e.formKey} form` : e.source}{e.meta?.page ? ` on ${e.meta.page}` : ''}{e.meta?.utm?.utm_source ? ` · source ${e.meta.utm.utm_source}` : ''}{e.consentAt ? ' · privacy consent given' : ''}{e.purgeAt ? ` · auto-deleted ${formatDate(e.purgeAt)}` : ''}</p>
              </>
            )}
            {tab === 'activity' && <div className="space-y-6"><FollowUps e={e} canWrite={canWrite} onChange={refresh} /><Notes notes={e.notes} canWrite={canWrite} onAdd={async (text) => { await api.post(`/enquiries/${open}/notes`, { text }); refresh(); }} /></div>}
            {tab === 'history' && <History items={e.history} />}
            {tab === 'quotes' && (e.quotes.length ? <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{e.quotes.map((x) => <li key={x.id}><Link to={`/quotes/${x.id}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50"><span><span className="font-mono">{x.number}</span> {x.title}</span><span className="flex items-center gap-2">{formatEUR(x.totals?.totalCents)}<StatusBadge status={x.status} /></span></Link></li>)}</ul> : <p className="text-sm text-slate-500">No quotes yet.</p>)}
            {can('enquiries.delete') && <button type="button" className="btn btn-ghost text-red-600" onClick={async () => { if (await confirm({ title: `Delete ${e.number} permanently?`, message: 'Use this for GDPR erasure requests. This cannot be undone.', danger: true, confirmLabel: 'Delete' })) { await api.delete(`/enquiries/${open}`); setSp({}); refresh(); toast('Enquiry deleted'); } }}><Trash2 size={14} /> Delete (GDPR erasure)</button>}
          </div>
        )}
      </Drawer>
    </>
  );
}

export function Orders() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(true);
  const open = sp.get('open');
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['orders', status, page, q], queryFn: () => api.get('/orders', { params: { status: status || undefined, page, q: q || undefined } }).then((r) => r.data), placeholderData: (p) => p });
  const detail = useQuery({ queryKey: ['order', open], queryFn: () => api.get(`/orders/${open}`).then(unwrap), enabled: Boolean(open) });
  const o = detail.data;
  const move = async (to) => {
    try { await api.patch(`/orders/${open}/status`, { status: to, note: note || undefined, notifyCustomer: notify }); setNote(''); qc.invalidateQueries({ queryKey: ['orders'] }); qc.invalidateQueries({ queryKey: ['order', open] }); toast(`Order marked ${to.replace(/_/g, ' ')}${notify ? ' — customer emailed' : ''}`); } catch (e) { toast(apiError(e).message, 'error'); }
  };
  return (
    <>
      <PageTitle title="Orders" subtitle="Online booking requests. Confirm availability, then move each order through collection and return." />
      <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: '', label: 'All' }, ...['pending_payment', 'pending_confirmation', 'confirmed', 'ready', 'out', 'returned', 'closed', 'unavailable', 'cancelled'].map((s) => ({ value: s, label: label(s) }))]} />
      <div className="relative my-4"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Order number, customer name or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search orders" /></div>
      <div className="mt-4">{isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title="No orders" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Order</th><th className="table-th">Customer</th><th className="table-th">Hire</th><th className="table-th">Total</th><th className="table-th">Payment</th><th className="table-th">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.data.map((x) => (
              <tr key={x.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSp({ open: x.id })}>
                <td className="table-td"><button type="button" className="font-mono font-semibold hover:text-brand-700" onClick={() => setSp({ open: x.id })}>{x.number}</button><p className="text-xs text-slate-500">{formatDate(x.createdAt, true)}</p></td>
                <td className="table-td">{x.customer?.firstName} {x.customer?.lastName}<p className="text-xs text-slate-500">{x.customer?.email}</p></td>
                <td className="table-td">{x.hireStart || x.hireDate}{x.hireEnd ? ` → ${x.hireEnd}` : ''}<p className="text-xs text-slate-500">{x.fulfilment}{x.fulfilment === 'delivery' && x.delivery?.county ? `, Co. ${x.delivery.county}` : ''}</p></td>
                <td className="table-td">{formatEUR(x.charges?.totalCents ?? x.totals?.total)}{x.priceToBeConfirmed && <span className="badge ml-1 bg-amber-50 text-amber-800">TBC</span>}</td>
                <td className="table-td"><StatusBadge status={x.paymentStatus === 'paid' ? 'published' : x.paymentStatus === 'failed' ? 'failed' : 'draft'} label={(x.paymentStatus || 'unpaid').replace('_', ' ')} /></td>
                <td className="table-td"><StatusBadge status={x.status} label={x.status.replace(/_/g, ' ')} /></td>
              </tr>))}</tbody></table>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}</div>
      <Drawer open={Boolean(open)} onClose={() => setSp({})} title={o ? `Order ${o.number}` : 'Order'} width="max-w-2xl">
        {!o ? <Spinner /> : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={o.status} label={o.status.replace(/_/g, ' ')} /><span>Hire {o.hireStart || o.hireDate}{o.hireEnd ? ` → ${o.hireEnd}` : ''}{o.hireDays ? ` (${o.hireDays} day${o.hireDays > 1 ? 's' : ''})` : ''} · {o.fulfilment === 'delivery' ? 'delivery' : 'collection'}</span>{o.enquiry && <Link className="text-brand-700" to={`/enquiries?open=${o.enquiry}`}>Linked enquiry</Link>}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3"><p className="label">Customer</p><p>{o.customer.firstName} {o.customer.lastName}{o.customer.company && ` · ${o.customer.company}`}</p><p><a className="text-brand-700" href={`mailto:${o.customer.email}`}>{o.customer.email}</a></p><p><a href={`tel:${o.customer.phone}`}>{o.customer.phone}</a></p></div>
              <div className="rounded-lg border border-slate-200 p-3"><p className="label">Billing address</p><p>{[o.address.line1, o.address.line2, o.address.town, `Co. ${o.address.county}`, o.address.eircode].filter(Boolean).join(', ')}</p></div>
              {o.delivery && <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2"><p className="label">Delivery / event location</p><p>{[o.delivery.line1, o.delivery.line2, o.delivery.town, o.delivery.county && `Co. ${o.delivery.county}`, o.delivery.eircode].filter(Boolean).join(', ')}</p>{o.delivery.contactOnDay && <p className="text-slate-600">On the day: {o.delivery.contactOnDay}</p>}{o.delivery.siteNotes && <p className="text-slate-600">Site: {o.delivery.siteNotes}</p>}</div>}
            </div>
            <table className="w-full rounded-lg border border-slate-200"><tbody className="divide-y divide-slate-100">
              {o.items.map((l) => <tr key={l.id}><td className="table-td">{l.qty} × {l.name}{l.sku && <span className="text-xs text-slate-500"> · {l.sku}</span>}<span className="block text-xs text-slate-500">{formatEUR(l.unitPriceExVatCents)} {l.pricingUnitLabel || 'each'}</span></td><td className="table-td text-right">{formatEUR(l.lineTotalExVatCents)}</td></tr>)}
              {(o.quoteItems || []).map((l) => <tr key={l.id} className="bg-amber-50/40"><td className="table-td">{l.qty} × {l.name} <span className="badge bg-amber-100 text-amber-800">quote</span></td><td className="table-td text-right">{l.priced ? formatEUR(l.unitPriceExVatCents * l.qty) : 'TBC'}</td></tr>)}
              {o.charges?.delivery?.status && o.charges.delivery.status !== 'none' && <tr><td className="table-td">{o.charges.delivery.label}</td><td className="table-td text-right">{o.charges.delivery.status === 'tbc' ? 'TBC' : formatEUR(o.charges.delivery.feeExVatCents)}</td></tr>}
              {o.charges?.damageWaiverExVatCents > 0 && <tr><td className="table-td">Damage waiver</td><td className="table-td text-right">{formatEUR(o.charges.damageWaiverExVatCents)}</td></tr>}
              {(o.charges?.adjustments || []).map((a) => <tr key={a.label}><td className="table-td">{a.label}</td><td className="table-td text-right">{formatEUR(a.amountExVatCents)}</td></tr>)}
              <tr><td className="table-td text-slate-500">VAT @ {o.charges?.vatRate ?? o.totals.vatRate}%</td><td className="table-td text-right">{formatEUR(o.charges?.vatCents ?? o.totals.vat)}</td></tr>
              <tr className="font-bold"><td className="table-td">{o.priceToBeConfirmed ? 'Total so far' : 'Total'}</td><td className="table-td text-right">{formatEUR(o.charges?.totalCents ?? o.totals.total)}</td></tr>
            </tbody></table>
            {can('orders.write') && (o.priceToBeConfirmed || (o.quoteItems || []).length > 0 || o.fulfilment === 'delivery') && !['cancelled', 'unavailable', 'closed'].includes(o.status) && <OrderPricing o={o} onSaved={() => { qc.invalidateQueries({ queryKey: ['order', open] }); qc.invalidateQueries({ queryKey: ['orders'] }); }} />}
            <OrderPaymentPanel o={o} onChange={() => qc.invalidateQueries({ queryKey: ['order', open] })} />
            {o.notes && <p className="rounded-lg bg-amber-50 p-3"><b>Customer notes:</b> {o.notes}</p>}
            {can('orders.write') && o.nextStatuses.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="label">Next step</p>
                <textarea rows={2} className="input mb-2" placeholder="Optional note (included in the customer email)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Status note" />
                <label className="mb-3 flex items-center gap-2"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email the customer</label>
                <div className="flex flex-wrap gap-2">{o.nextStatuses.map((s) => <button key={s} type="button" className={['unavailable', 'cancelled'].includes(s) ? 'btn btn-secondary text-red-600' : 'btn btn-primary'} onClick={() => move(s)}>Mark {s.replace(/_/g, ' ')}</button>)}</div>
              </div>
            )}
            <div><p className="label">History</p><ol className="space-y-1">{o.statusHistory.map((h, i) => <li key={i} className="text-xs text-slate-600">{formatDate(h.at, true)} — {h.from ? `${h.from.replace(/_/g, ' ')} → ` : ''}<b>{h.status.replace(/_/g, ' ')}</b> {h.by && `by ${h.by}`}{h.note && ` · “${h.note}”`}</li>)}</ol></div>
            <Notes notes={o.staffNotes} canWrite={can('orders.write')} onAdd={async (text) => { await api.post(`/orders/${open}/notes`, { text }); qc.invalidateQueries({ queryKey: ['order', open] }); }} />
          </div>
        )}
      </Drawer>
    </>
  );
}

/** Office confirms what the website couldn’t price: quote-only items, delivery, adjustments. */
function OrderPricing({ o, onSaved }) {
  const toast = useToast();
  const [open, setOpen] = useState(o.priceToBeConfirmed);
  const [prices, setPrices] = useState(Object.fromEntries((o.quoteItems || []).map((q) => [q.id, q.priced ? (q.unitPriceExVatCents / 100).toFixed(2) : ''])));
  const [delivery, setDelivery] = useState(o.charges?.delivery?.status === 'priced' ? (o.charges.delivery.feeExVatCents / 100).toFixed(2) : '');
  const [adj, setAdj] = useState(o.charges?.adjustments?.map((a) => ({ label: a.label, amount: (a.amountExVatCents / 100).toFixed(2) })) || []);
  const [err, setErr] = useState(null);
  const cents = (v) => Math.round(Number(String(v).replace(',', '.') || 0) * 100);
  if (!open) return <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>Adjust pricing</button>;
  const save = async () => {
    setErr(null);
    try {
      await api.put(`/orders/${o.id}/pricing`, {
        quoteItems: (o.quoteItems || []).filter((q) => prices[q.id] !== '').map((q) => ({ id: q.id, unitPriceExVatCents: cents(prices[q.id]) })),
        ...(o.fulfilment === 'delivery' && delivery !== '' ? { deliveryFeeExVatCents: cents(delivery) } : {}),
        adjustments: adj.filter((a) => a.label && a.amount !== '').map((a) => ({ label: a.label, amountExVatCents: cents(a.amount) })),
      });
      toast('Pricing confirmed — you can now request payment');
      setOpen(false);
      onSaved();
    } catch (e) { setErr(apiError(e)); }
  };
  return (
    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/50 p-3">
      <p className="label mb-0">Confirm pricing (ex VAT)</p>
      {err && <ErrorBox error={err} />}
      {(o.quoteItems || []).map((q) => <label key={q.id} className="flex items-center justify-between gap-3 text-sm"><span>{q.qty} × {q.name} — unit price €</span><input className="input w-28" inputMode="decimal" value={prices[q.id]} onChange={(e) => setPrices({ ...prices, [q.id]: e.target.value })} aria-label={`Unit price for ${q.name}`} /></label>)}
      {o.fulfilment === 'delivery' && <label className="flex items-center justify-between gap-3 text-sm"><span>Delivery &amp; collection to {o.delivery?.town || o.delivery?.county || 'site'} €</span><input className="input w-28" inputMode="decimal" value={delivery} onChange={(e) => setDelivery(e.target.value)} aria-label="Delivery charge" /></label>}
      {adj.map((a, i) => <div key={i} className="flex gap-2"><input className="input" placeholder="Adjustment (e.g. Discount)" value={a.label} onChange={(e) => setAdj(adj.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label="Adjustment label" /><input className="input w-28" inputMode="decimal" placeholder="-50.00" value={a.amount} onChange={(e) => setAdj(adj.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} aria-label="Adjustment amount" /></div>)}
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdj([...adj, { label: '', amount: '' }])}>+ Adjustment</button><button type="button" className="btn btn-primary btn-sm" onClick={save}>Save pricing</button>{!o.priceToBeConfirmed && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>}</div>
      <p className="text-xs text-slate-500">Totals and VAT are recalculated by the server.</p>
    </div>
  );
}
