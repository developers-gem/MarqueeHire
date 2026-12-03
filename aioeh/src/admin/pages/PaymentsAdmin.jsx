'use client';
import { useState } from 'react';
import { Link, useSearchParams } from '@/admin/lib/nav.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Search, RefreshCw, Link2, Copy, Send, X, ShieldAlert, CheckCircle2, Undo2, FlaskConical } from 'lucide-react';
import { api, apiError, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { PageTitle, Spinner, StatusBadge, Pagination, Drawer, Modal, ErrorBox, EmptyState, formatEUR, formatDate, useToast, useConfirm, Tabs, cn } from '../components/ui/index.jsx';

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const toCents = (v) => Math.round(Number(String(v).replace(',', '.') || 0) * 100);
const PURPOSE = { reference: 'Pay Online (AIO ref)', order: 'Online order', payment_request: 'Payment link' };
const refundLabel = (p) => (p.status === 'refunded' ? 'Refunded' : p.status === 'partially_refunded' ? `Part refunded (${formatEUR(p.refundedCents)})` : p.refunds?.some((r) => r.status === 'pending') ? 'Refund pending' : null);

function Tile({ label, value, sub, tone }) {
  return <div className={cn('card p-4', tone === 'warn' && 'border-amber-300 bg-amber-50/60', tone === 'bad' && 'border-red-300 bg-red-50/60')}><p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>;
}

export function ProviderBanner({ provider }) {
  if (!provider) return null;
  if (provider.name === 'none') return <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">No payment provider is connected yet. Pay Online uses the existing payment page (Website settings → Pay online) and orders are “request to book”. Payment links and card payments start working once the client’s provider is configured.</p>;
  if (provider.sandbox) return <p className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><FlaskConical size={16} /> <span><b>Sandbox mode</b> — the built-in test gateway is active. No real money moves. Use the test cards on its payment page.</span></p>;
  return null;
}

export function Payments() {
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [tab, setTab] = useState(sp.get('tab') || 'transactions');
  const [f, setF] = useState({ status: '', purpose: '', refund: '', flagged: false, from: '', to: '', q: '' });
  const [page, setPage] = useState(1);
  const [linkOpen, setLinkOpen] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const params = { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), flagged: f.flagged ? 'true' : undefined, page };
  const summary = useQuery({ queryKey: ['payments-summary'], queryFn: () => api.get('/payments/summary').then(unwrap) });
  const { data, isLoading } = useQuery({ queryKey: ['payments', params], queryFn: () => api.get('/payments', { params }).then((r) => r.data), placeholderData: (p) => p, enabled: tab === 'transactions' });
  const s = summary.data;
  const set = (patch) => { setF({ ...f, ...patch }); setPage(1); };
  const exportCsv = async () => {
    const r = await api.get('/payments/export.csv', { params: { ...params, page: undefined }, responseType: 'blob' });
    const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = `payments-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const reconcile = async () => { try { const r = await api.post('/payments/reconcile').then(unwrap); toast(`Checked ${r.checked} pending payment(s) with the provider — ${r.updated} updated`); qc.invalidateQueries({ queryKey: ['payments'] }); qc.invalidateQueries({ queryKey: ['payments-summary'] }); } catch (e) { toast(apiError(e).message, 'error'); } };
  return (
    <>
      <PageTitle title="Payments" subtitle="Every online payment, refund and payment link. Statuses come only from the payment provider (signed webhooks and server-side checks)." actions={<>
        {can('payments.write') && <button type="button" className="btn btn-primary" onClick={() => setLinkOpen(true)} disabled={s?.provider?.name === 'none'}><Link2 size={15} /> New payment link</button>}
        {can('payments.write') && <button type="button" className="btn btn-secondary" onClick={reconcile} disabled={s?.provider?.name === 'none'}><RefreshCw size={15} /> Check pending</button>}
        <button type="button" className="btn btn-secondary" onClick={exportCsv}><Download size={15} /> Export CSV</button></>} />
      <ProviderBanner provider={s?.provider} />
      {s && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Received today" value={formatEUR(s.today.amountCents)} sub={`${s.today.count} payment(s)`} />
          <Tile label="Last 30 days" value={formatEUR(s.last30.amountCents)} sub={`${s.last30.count} payments · ${formatEUR(s.last30.refundedCents)} refunded`} />
          <Tile label="Failed / cancelled (30 days)" value={s.failed30.count} sub={formatEUR(s.failed30.amountCents)} tone={s.failed30.count ? 'warn' : undefined} />
          <Tile label="Awaiting the provider" value={s.pending.count} sub={`${formatEUR(s.pending.amountCents)} · ${s.refundsPending} refund(s) pending`} />
          {s.flagged > 0 && <button type="button" className="text-left" onClick={() => { setTab('transactions'); set({ flagged: true }); }}><Tile label="Needs review" value={s.flagged} sub="Amount mismatch reported by the provider — not marked paid" tone="bad" /></button>}
          <Tile label="Open payment links" value={s.openRequests.count} sub={formatEUR(s.openRequests.amountCents)} />
        </div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'transactions', label: 'Transactions' }, { value: 'links', label: 'Payment links', count: s?.openRequests.count }, { value: 'webhooks', label: 'Provider events' }]} />
      <div className="mt-4">
        {tab === 'transactions' && (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              <div className="relative min-w-56 flex-1"><Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Reference, payer, email, provider ref or last 4" value={f.q} onChange={(e) => set({ q: e.target.value })} aria-label="Search payments" /></div>
              <select className="input w-auto" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status"><option value="">All statuses</option><option value="paid">Paid (incl. refunded)</option>{['succeeded', 'pending', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select>
              <select className="input w-auto" value={f.purpose} onChange={(e) => set({ purpose: e.target.value })} aria-label="Type"><option value="">All types</option>{Object.entries(PURPOSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <select className="input w-auto" value={f.refund} onChange={(e) => set({ refund: e.target.value })} aria-label="Refunds"><option value="">Any refund status</option><option value="none">Not refunded</option><option value="pending">Refund pending</option><option value="partial">Partly refunded</option><option value="full">Fully refunded</option></select>
              <label className="flex items-center gap-1 text-sm">From <input type="date" className="input w-auto" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
              <label className="flex items-center gap-1 text-sm">To <input type="date" className="input w-auto" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={f.flagged} onChange={(e) => set({ flagged: e.target.checked })} /> Needs review</label>
            </div>
            {isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title="No payments match" /> : (
              <div className="card overflow-x-auto">
                <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Date</th><th className="table-th">Reference</th><th className="table-th">Payer</th><th className="table-th text-right">Amount</th><th className="table-th">Card</th><th className="table-th">Status</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{data.data.map((p) => (
                    <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSp({ tab, open: p.id })}>
                      <td className="table-td text-slate-500">{formatDate(p.paidAt || p.createdAt, true)}</td>
                      <td className="table-td"><button type="button" className="font-mono font-semibold hover:text-brand-700" onClick={() => setSp({ tab, open: p.id })}>{p.reference}</button><p className="text-xs text-slate-500">{PURPOSE[p.purpose]}</p></td>
                      <td className="table-td">{p.payer?.name}<p className="text-xs text-slate-500">{p.payer?.email}</p></td>
                      <td className="table-td text-right font-semibold">{formatEUR(p.amountCents)}{p.refundedCents > 0 && <p className="text-xs font-normal text-red-600">−{formatEUR(p.refundedCents)}</p>}</td>
                      <td className="table-td text-slate-600">{p.method?.last4 ? `${p.method.brand} •••• ${p.method.last4}` : '—'}</td>
                      <td className="table-td"><StatusBadge status={p.status} label={p.status.replace('_', ' ')} />{p.flags?.length > 0 && <span className="badge ml-1 bg-red-100 text-red-700">review</span>}</td>
                    </tr>))}</tbody></table>
                <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
              </div>
            )}
          </>
        )}
        {tab === 'links' && <PaymentLinks onNew={() => setLinkOpen(true)} />}
        {tab === 'webhooks' && (
          <div className="card overflow-x-auto"><table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Received</th><th className="table-th">Provider</th><th className="table-th">Event</th><th className="table-th">Result</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{(s?.recentWebhooks || []).map((w) => <tr key={w.id}><td className="table-td text-slate-500">{formatDate(w.receivedAt, true)}</td><td className="table-td">{w.provider}</td><td className="table-td font-mono text-xs">{w.type}</td><td className="table-td"><StatusBadge status={w.status === 'processed' ? 'published' : w.status === 'failed' ? 'failed' : 'draft'} label={w.status} /> <span className="text-xs text-slate-500">{w.result}</span></td></tr>)}
              {!s?.recentWebhooks?.length && <tr><td className="table-td text-slate-500" colSpan={4}>No provider events received yet.</td></tr>}</tbody></table>
            <p className="p-3 text-xs text-slate-500">Only signature-verified events are stored; each event is processed once. Rejected (unsigned or forged) events appear in the audit log under Security events.</p></div>
        )}
      </div>
      <PaymentDrawer id={sp.get('open')} onClose={() => setSp({ tab })} />
      <PaymentLinkModal open={linkOpen} onClose={() => setLinkOpen(false)} />
    </>
  );
}

function PaymentDrawer({ id, onClose }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: p, refetch } = useQuery({ queryKey: ['payment', id], queryFn: () => api.get(`/payments/${id}`).then(unwrap), enabled: Boolean(id) });
  const { data: summary } = useQuery({ queryKey: ['payments-summary'], queryFn: () => api.get('/payments/summary').then(unwrap) });
  const caps = summary?.provider?.name === p?.provider ? summary?.provider?.capabilities : null;
  const [refund, setRefund] = useState(null); // { amount, reason, key, manual, reference }
  const [err, setErr] = useState(null);
  const done = (msg) => { refetch(); qc.invalidateQueries({ queryKey: ['payments'] }); qc.invalidateQueries({ queryKey: ['payments-summary'] }); toast(msg); };
  const verify = async () => { try { await api.post(`/payments/${id}/verify`); done('Checked with the provider'); } catch (e) { toast(apiError(e).message, 'error'); } };
  const submitRefund = async () => {
    setErr(null);
    const amountCents = toCents(refund.amount);
    if (!(await confirm({ title: `${refund.manual ? 'Record' : 'Refund'} ${formatEUR(amountCents)}?`, message: refund.manual ? 'Use this only for refunds already made in the provider dashboard or by bank transfer.' : 'The refund is sent to the payment provider and returned to the customer’s card. This cannot be undone.', danger: !refund.manual, confirmLabel: refund.manual ? 'Record refund' : 'Refund now' }))) return;
    try {
      if (refund.manual) await api.post(`/payments/${id}/manual-refunds`, { amountCents, reason: refund.reason, reference: refund.reference || undefined });
      else await api.post(`/payments/${id}/refunds`, { amountCents, reason: refund.reason }, { headers: { 'Idempotency-Key': refund.key } });
      setRefund(null);
      done(refund.manual ? 'Refund recorded' : 'Refund requested — the provider confirms it shortly');
    } catch (e) { setErr(apiError(e)); }
  };
  return (
    <Drawer open={Boolean(id)} onClose={() => { setRefund(null); onClose(); }} title={p ? `${formatEUR(p.amountCents)} — ${p.reference}` : 'Payment'} width="max-w-2xl">
      {!p ? <Spinner /> : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge status={p.status} label={p.status.replace('_', ' ')} />{refundLabel(p) && <span className="badge bg-red-50 text-red-700">{refundLabel(p)}</span>}<span className="text-slate-500">{PURPOSE[p.purpose]}</span></div>
          {p.flags?.includes('amount_mismatch') && <p className="flex gap-2 rounded-lg bg-red-50 p-3 text-red-800"><ShieldAlert size={16} className="shrink-0" /> The provider reported a different amount from the one requested. This payment was NOT marked as paid — check it in the provider dashboard.</p>}
          {p.failureReason && ['failed', 'cancelled', 'expired'].includes(p.status) && <p className="rounded-lg bg-amber-50 p-3"><b>Not completed:</b> {p.failureReason}</p>}
          <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
            {[['Amount', formatEUR(p.amountCents)], ['Refunded', formatEUR(p.refundedCents || 0)], ['Created', formatDate(p.createdAt, true)], ['Paid', p.paidAt ? formatDate(p.paidAt, true) : '—'],
              ['Card', p.method?.last4 ? `${p.method.brand} •••• ${p.method.last4}` : '—'], ['Provider', p.provider], ['Provider reference', <span key="r" className="font-mono text-xs break-all">{p.providerRef || '—'}</span>], ['Last checked with provider', p.verifiedAt ? formatDate(p.verifiedAt, true) : '—'],
              ['Payer', <span key="p">{p.payer?.name}<br /><a className="text-brand-700" href={`mailto:${p.payer?.email}`}>{p.payer?.email}</a></span>],
              ['Linked to', <span key="l" className="space-y-0.5">{p.order && <Link className="block text-brand-700" to={`/orders?open=${p.order.id}`}>Order {p.order.number} ({p.order.paymentStatus?.replace('_', ' ')})</Link>}{p.customer && <Link className="block text-brand-700" to={`/customers?open=${p.customer.id}`}>{p.customer.name}</Link>}{p.paymentRequest && <span className="block">Payment link {p.paymentRequest.number}</span>}{!p.order && !p.customer && !p.paymentRequest && '—'}</span>],
            ].map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <div className="flex flex-wrap gap-2">
            {can('payments.write') && p.providerRef && caps?.retrieve && <button type="button" className="btn btn-secondary btn-sm" onClick={verify}><CheckCircle2 size={14} /> Check with provider</button>}
            {can('payments.publish') && p.refundableCents > 0 && caps?.refunds && <button type="button" className="btn btn-secondary btn-sm text-red-700" onClick={() => setRefund({ amount: (p.refundableCents / 100).toFixed(2), reason: '', key: newKey(), manual: false })}><Undo2 size={14} /> Refund</button>}
            {can('payments.write') && p.refundableCents > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRefund({ amount: (p.refundableCents / 100).toFixed(2), reason: '', manual: true, reference: '' })}>Record external refund</button>}
          </div>
          {refund && (
            <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-3">
              <p className="font-semibold">{refund.manual ? 'Record a refund made outside this system' : 'Refund to the customer’s card'}</p>
              {err && <ErrorBox error={err} />}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="label">Amount (€) — up to {formatEUR(p.refundableCents)}</span><input className="input" inputMode="decimal" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} aria-invalid={err?.fields?.amountCents ? 'true' : undefined} />{err?.fields?.amountCents && <span className="error">{err.fields.amountCents}</span>}</label>
                {refund.manual && <label className="block"><span className="label">Refund reference (optional)</span><input className="input" value={refund.reference} onChange={(e) => setRefund({ ...refund, reference: e.target.value })} /></label>}
              </div>
              <label className="block"><span className="label">Reason</span><input className="input" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} placeholder="e.g. 10 chairs returned unused" />{err?.fields?.reason && <span className="error">{err.fields.reason}</span>}</label>
              <div className="flex gap-2"><button type="button" className="btn btn-primary btn-sm" onClick={submitRefund}>{refund.manual ? 'Record refund' : 'Refund'}</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRefund(null); setErr(null); }}>Cancel</button></div>
            </div>
          )}
          {p.refunds?.length > 0 && (
            <div><p className="label">Refunds</p><ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{p.refunds.map((r) => <li key={r._id || r.refundRef} className="flex justify-between gap-3 px-3 py-2"><span>{formatEUR(r.amountCents)} — {r.reason}<span className="block text-xs text-slate-500">{r.manual ? 'Recorded manually' : 'Via provider'} by {r.byName || 'provider'} · {formatDate(r.at, true)} · <span className="font-mono">{r.refundRef}</span></span></span><StatusBadge status={r.status === 'succeeded' ? 'published' : r.status === 'failed' ? 'failed' : 'draft'} label={r.status} /></li>)}</ul></div>
          )}
          <div><p className="label">Status history</p><ol className="space-y-1">{(p.events || []).map((e, i) => <li key={i} className="text-xs text-slate-600">{formatDate(e.at, true)} — <b>{e.status}</b> <span className="text-slate-400">({e.source}{e.by ? ` · ${e.by}` : ''}{e.eventId ? ` · ${e.eventId}` : ''})</span>{e.note && ` — ${e.note}`}</li>)}</ol></div>
          {p.webhooks?.length > 0 && <div><p className="label">Provider events</p><ul className="space-y-1">{p.webhooks.map((w) => <li key={w.id} className="text-xs text-slate-600">{formatDate(w.receivedAt, true)} — <span className="font-mono">{w.type}</span> · {w.status} {w.result && `· ${w.result}`}</li>)}</ul></div>}
          <p className="text-xs text-slate-500">Card numbers and security codes are never received or stored — only the provider’s reference and the card brand and last four digits it reports.</p>
        </div>
      )}
    </Drawer>
  );
}

function PaymentLinks({ onNew }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const [shown, setShown] = useState(null);
  const { data, isLoading } = useQuery({ queryKey: ['payment-links', status, page], queryFn: () => api.get('/payment-requests', { params: { status: status || undefined, page } }).then((r) => r.data) });
  const act = async (fn, msg) => { try { const r = await fn(); qc.invalidateQueries({ queryKey: ['payment-links'] }); qc.invalidateQueries({ queryKey: ['payments-summary'] }); toast(msg); if (r?.data?.data?.url) setShown(r.data.data.url); } catch (e) { toast(apiError(e).message, 'error'); } };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2"><select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Link status"><option value="">All</option>{['open', 'paid', 'expired', 'cancelled'].map((x) => <option key={x}>{x}</option>)}</select>{can('payments.write') && <button type="button" className="btn btn-secondary btn-sm" onClick={onNew}><Link2 size={14} /> New payment link</button>}</div>
      {shown && <p className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm"><span className="break-all font-mono text-xs">{shown}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(shown)}><Copy size={14} /> Copy</button></p>}
      {isLoading ? <Spinner /> : !data?.data.length ? <EmptyState title="No payment links" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Link</th><th className="table-th">Customer</th><th className="table-th text-right">Amount</th><th className="table-th">Expires</th><th className="table-th">Status</th><th className="table-th"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.data.map((r) => (
              <tr key={r.id}>
                <td className="table-td"><b className="font-mono">{r.reference}</b><p className="text-xs text-slate-500">{r.number} · {r.kind}{r.description ? ` · ${r.description}` : ''}</p></td>
                <td className="table-td">{r.name || '—'}<p className="text-xs text-slate-500">{r.email}</p></td>
                <td className="table-td text-right font-semibold">{formatEUR(r.amountCents)}</td>
                <td className="table-td text-slate-500">{formatDate(r.expiresAt)}<p className="text-xs">sent {r.sentCount}×</p></td>
                <td className="table-td"><StatusBadge status={r.status === 'paid' ? 'published' : r.status === 'open' ? 'draft' : 'archived'} label={r.status} /></td>
                <td className="table-td">{can('payments.write') && r.status === 'open' && <div className="flex justify-end gap-1"><button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => api.post(`/payment-requests/${r.id}/resend`), 'New link emailed — the old link no longer works')}><Send size={14} /> Resend</button><button type="button" className="btn btn-ghost btn-icon text-red-600" aria-label={`Cancel link ${r.number}`} onClick={() => act(() => api.post(`/payment-requests/${r.id}/cancel`), 'Link cancelled')}><X size={14} /></button></div>}</td>
              </tr>))}</tbody></table>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}
    </>
  );
}

export function PaymentLinkModal({ open, onClose, order }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState({ reference: '', amount: '', email: '', name: '', description: '', kind: 'full', expiresInDays: '', send: true });
  const [err, setErr] = useState(null);
  const [result, setResult] = useState(null);
  const f = err?.fields || {};
  const submit = async () => {
    setErr(null);
    try {
      const body = { amountCents: toCents(v.amount), reference: v.reference || undefined, email: v.email || undefined, name: v.name || undefined, description: v.description || undefined, kind: v.kind, expiresInDays: v.expiresInDays ? Number(v.expiresInDays) : undefined, send: v.send, order };
      const r = await api.post('/payment-requests', body).then(unwrap);
      setResult(r);
      qc.invalidateQueries({ queryKey: ['payment-links'] }); qc.invalidateQueries({ queryKey: ['payments-summary'] });
      toast(v.send ? `Payment link emailed to ${r.request.email}` : 'Payment link created');
    } catch (e) { setErr(apiError(e)); }
  };
  const close = () => { setResult(null); setErr(null); setV({ reference: '', amount: '', email: '', name: '', description: '', kind: 'full', expiresInDays: '', send: true }); onClose(); };
  const inp = (k, label, props = {}) => <label className="block text-sm"><span className="label">{label}</span><input className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} aria-invalid={f[k] ? 'true' : undefined} {...props} />{f[k] && <span className="error">{f[k]}</span>}</label>;
  return (
    <Modal open={open} onClose={close} title="New payment link" size="lg" footer={result ? <button type="button" className="btn btn-primary" onClick={close}>Done</button> : <><button type="button" className="btn btn-secondary" onClick={close}>Cancel</button><button type="button" className="btn btn-primary" onClick={submit}>{v.send ? 'Create & email link' : 'Create link'}</button></>}>
      {result ? (
        <div className="space-y-3 text-sm"><p>Payment link <b>{result.request.number}</b> for <b>{formatEUR(result.request.amountCents)}</b> ({result.request.reference}) is ready{v.send ? ` and was emailed to ${result.request.email}` : ''}.</p>
          <p className="flex items-center gap-2 rounded-lg bg-slate-50 p-3"><span className="font-mono text-xs break-all">{result.url}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(result.url)}><Copy size={14} /> Copy</button></p>
          <p className="text-xs text-slate-500">This is the only time the full link is shown — for security only a fingerprint is stored. “Resend” issues a new link.</p></div>
      ) : (
        <div className="space-y-3">
          {err && !Object.keys(f).length && <ErrorBox error={err} />}
          <div className="grid gap-3 sm:grid-cols-2">
            {inp('reference', 'AIO reference', { placeholder: 'AIO12345' })}{inp('amount', 'Amount (€)', { inputMode: 'decimal', placeholder: '500.00' })}
            {f.amountCents && <span className="error sm:col-span-2">{f.amountCents}</span>}
            {inp('email', 'Customer email', { type: 'email' })}{inp('name', 'Customer name')}
            <label className="block text-sm"><span className="label">Type</span><select className="input" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>{['full', 'deposit', 'balance', 'other'].map((k) => <option key={k}>{k}</option>)}</select></label>
            {inp('expiresInDays', 'Expires after (days)', { type: 'number', min: 1, max: 90, placeholder: 'default' })}
          </div>
          {inp('description', 'Description shown to the customer', { placeholder: 'e.g. Deposit for wedding marquee, 19 June 2027' })}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.send} onChange={(e) => setV({ ...v, send: e.target.checked })} /> Email the link to the customer now</label>
        </div>
      )}
    </Modal>
  );
}

/** Payment panel inside an order: amounts, payments, links, and “request payment”. */
export function OrderPaymentPanel({ o, onChange }) {
  const { can } = useAuth();
  const toast = useToast();
  const [result, setResult] = useState(null);
  const total = o.charges?.totalCents ?? o.totals?.total ?? 0;
  const request = async (kind) => {
    try { const r = await api.post(`/orders/${o.id}/payment-request`, { kind }).then(unwrap); setResult(r); toast(`${kind[0].toUpperCase()}${kind.slice(1)} payment link emailed to ${r.request.email}`); onChange(); } catch (e) { toast(apiError(e).message, 'error'); }
  };
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="label mb-0">Payment</p><StatusBadge status={o.paymentStatus === 'paid' ? 'published' : ['failed', 'refunded'].includes(o.paymentStatus) ? 'failed' : 'draft'} label={(o.paymentStatus || 'unpaid').replace('_', ' ')} /></div>
      <dl className="grid grid-cols-3 gap-2 text-center"><div className="rounded bg-slate-50 p-2"><dt className="text-xs text-slate-500">Total</dt><dd className="font-bold">{o.priceToBeConfirmed ? 'TBC' : formatEUR(total)}</dd></div><div className="rounded bg-slate-50 p-2"><dt className="text-xs text-slate-500">Paid</dt><dd className="font-bold text-emerald-700">{formatEUR((o.amountPaidCents || 0) - (o.amountRefundedCents || 0))}</dd></div><div className="rounded bg-slate-50 p-2"><dt className="text-xs text-slate-500">Balance</dt><dd className="font-bold">{o.priceToBeConfirmed ? 'TBC' : formatEUR(o.balanceCents)}</dd></div></dl>
      {can('orders.write') && can('payments.write') && !o.priceToBeConfirmed && o.balanceCents > 0 && !['cancelled', 'unavailable'].includes(o.status) && (
        <div className="flex flex-wrap gap-2">{(o.amountPaidCents || 0) === 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => request('deposit')}><Link2 size={14} /> Request deposit</button>}<button type="button" className="btn btn-primary btn-sm" onClick={() => request('balance')}><Link2 size={14} /> Request {(o.amountPaidCents || 0) > 0 ? 'balance' : 'full payment'} ({formatEUR(o.balanceCents)})</button></div>
      )}
      {o.priceToBeConfirmed && <p className="text-xs text-amber-700">Confirm the pricing below before requesting payment.</p>}
      {result && <p className="flex items-center gap-2 rounded bg-emerald-50 p-2 text-xs"><span className="font-mono break-all">{result.url}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(result.url)}><Copy size={12} /></button></p>}
      {o.payments?.length > 0 && <ul className="divide-y divide-slate-100 text-xs">{o.payments.map((p) => <li key={p.id} className="flex justify-between gap-2 py-1.5"><Link className="text-brand-700" to={`/payments?open=${p.id}`}>{formatDate(p.createdAt, true)} · {formatEUR(p.amountCents)}{p.method?.last4 ? ` · •••• ${p.method.last4}` : ''}</Link><StatusBadge status={p.status} label={p.status.replace('_', ' ')} /></li>)}</ul>}
      {o.paymentRequests?.length > 0 && <ul className="text-xs text-slate-600">{o.paymentRequests.map((r) => <li key={r.id}>Link {r.number}: {formatEUR(r.amountCents)} ({r.kind}) — <b>{r.status}</b>, expires {formatDate(r.expiresAt)}</li>)}</ul>}
    </div>
  );
}
