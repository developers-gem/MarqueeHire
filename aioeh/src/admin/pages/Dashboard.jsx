'use client';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@/admin/lib/nav.jsx';
import { FileText, Inbox, Receipt, CreditCard, Image, ShoppingBag, Newspaper, PenLine } from 'lucide-react';
import { api, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { PageTitle, Spinner, StatusBadge, formatEUR, formatDate, ErrorBox } from '../components/ui/index.jsx';

function Stat({ icon: I, label, value, to, tone = 'brand' }) {
  const body = (
    <div className="card flex items-center gap-4 p-4 transition hover:border-brand-300">
      <span className={`grid h-11 w-11 place-items-center rounded-lg ${tone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-brand-50 text-brand-700'}`}><I size={20} /></span>
      <span><span className="block text-2xl font-bold text-ink">{value}</span><span className="text-sm text-slate-500">{label}</span></span>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const { data: d, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get('/dashboard').then(unwrap) });
  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const c = d.counts;
  return (
    <>
      <PageTitle title={`Hello, ${user.name.split(' ')[0]}`} subtitle="Here’s what’s happening on the website." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
        {c.enquiriesNew != null && <Stat icon={Inbox} label={`New enquiries · ${c.enquiries30} in 30 days`} value={c.enquiriesNew} to="/enquiries" tone={c.enquiriesNew ? 'amber' : 'brand'} />}
        {c.followUpsDue != null && <Stat icon={Inbox} label={`Follow-ups due · ${c.myEnquiries} open enquiries assigned to you`} value={c.followUpsDue} to="/enquiries?followUp=due" tone={c.followUpsDue ? 'amber' : 'brand'} />}
        {c.quotesOpen != null && <Stat icon={Receipt} label="Quotes awaiting a reply" value={c.quotesOpen} to="/quotes?status=sent" />}
        {c.ordersPending != null && <Stat icon={Receipt} label="Orders awaiting confirmation" value={c.ordersPending} to="/orders" tone={c.ordersPending ? 'amber' : 'brand'} />}
        {c.payments30 && <Stat icon={CreditCard} label={`Paid online · ${c.payments30.count} payments (30 days)`} value={formatEUR(c.payments30.amountCents)} to="/payments" />}
        <Stat icon={PenLine} label="Pages with unpublished changes" value={c.drafts} to={can('pages.read') ? '/pages' : undefined} tone={c.drafts ? 'amber' : 'brand'} />
        <Stat icon={FileText} label="Website pages" value={c.pages} to={can('pages.read') ? '/pages' : undefined} />
        <Stat icon={ShoppingBag} label="Published products" value={c.products} to={can('products.read') ? '/c/products' : undefined} />
        <Stat icon={Newspaper} label="Published articles" value={c.posts} to={can('posts.read') ? '/c/posts' : undefined} />
        <Stat icon={Image} label="Media files" value={c.media} to={can('media.read') ? '/media' : undefined} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        {can('enquiries.read') && (
          <section className="card xl:col-span-1"><h2 className="border-b border-slate-200 px-4 py-3 font-bold">Latest enquiries</h2>
            <ul className="divide-y divide-slate-100">{d.latestEnquiries.map((e) => <li key={e.id}><Link to={`/enquiries?open=${e.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><span className="truncate"><span className="font-mono text-xs text-slate-500">{e.number}</span> <b>{e.name || 'Website visitor'}</b> · {e.eventType || e.formKey}</span><StatusBadge status={e.status} /></Link></li>)}
              {!d.latestEnquiries.length && <li className="px-4 py-6 text-sm text-slate-500">No enquiries yet.</li>}</ul></section>
        )}
        {can('orders.read') && (
          <section className="card"><h2 className="border-b border-slate-200 px-4 py-3 font-bold">Latest orders</h2>
            <ul className="divide-y divide-slate-100">{d.latestOrders.map((o) => <li key={o.id}><Link to={`/orders?open=${o.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><span className="truncate"><b>{o.number}</b> · {o.name} · {formatEUR(o.totalCents)}</span><StatusBadge status={o.status} /></Link></li>)}
              {!d.latestOrders.length && <li className="px-4 py-6 text-sm text-slate-500">No orders yet.</li>}</ul></section>
        )}
        {can('audit.read') && (
          <section className="card"><h2 className="border-b border-slate-200 px-4 py-3 font-bold">Recent activity</h2>
            <ul className="divide-y divide-slate-100">{d.recentActivity.map((a) => <li key={a.id} className="px-4 py-2.5 text-sm"><p className="truncate">{a.summary}</p><p className="text-xs text-slate-500">{a.actor} · {formatDate(a.at, true)}</p></li>)}</ul></section>
        )}
      </div>
    </>
  );
}
