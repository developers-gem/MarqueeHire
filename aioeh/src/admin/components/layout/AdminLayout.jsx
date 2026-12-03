'use client';
import { useState } from 'react';
import { NavLink, Navigate, useLocation, Link } from '@/admin/lib/nav.jsx';
import { LayoutDashboard, FileText, Image, ShoppingBag, Tags, Images, MessageSquareQuote, Newspaper, HelpCircle, Users, Briefcase, Menu as MenuIcon, Settings, Search, Inbox, Receipt, CreditCard, UserCog, ShieldCheck, History, LogOut, ExternalLink, ClipboardList, Award, X, Layers, FileSpreadsheet, Contact, BookOpen } from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';
import { Spinner, cn } from '../ui/index.jsx';

const SITE = (typeof window !== 'undefined' ? window.location.origin : '');
export const NAV = [
  { group: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.read', end: true }] },
  { group: 'Website', items: [
    { to: '/pages', label: 'Pages', icon: FileText, perm: 'pages.read' },
    { to: '/media', label: 'Media library', icon: Image, perm: 'media.read' },
    { to: '/menus', label: 'Navigation', icon: MenuIcon, perm: 'menus.read' },
    { to: '/seo', label: 'SEO & redirects', icon: Search, perm: 'seo.read' },
  ] },
  { group: 'Content', items: [
    { to: '/c/services', label: 'Services', icon: Layers, perm: 'services.read' },
    { to: '/c/posts', label: 'News & blog', icon: Newspaper, perm: 'posts.read' },
    { to: '/c/galleries', label: 'Galleries', icon: Images, perm: 'galleries.read' },
    { to: '/c/testimonials', label: 'Testimonials', icon: MessageSquareQuote, perm: 'testimonials.read' },
    { to: '/c/caseStudies', label: 'Case studies', icon: Award, perm: 'caseStudies.read' },
    { to: '/c/team', label: 'Team', icon: Users, perm: 'team.read' },
    { to: '/c/faqs', label: 'FAQs', icon: HelpCircle, perm: 'faqs.read' },
    { to: '/c/jobs', label: 'Careers', icon: Briefcase, perm: 'jobs.read' },
  ] },
  { group: 'Catalogue', items: [
    { to: '/c/products', label: 'Products', icon: ShoppingBag, perm: 'products.read' },
    { to: '/c/categories', label: 'Categories', icon: Tags, perm: 'products.read' },
  ] },
  { group: 'Sales', items: [
    { to: '/enquiries', label: 'Enquiries', icon: Inbox, perm: 'enquiries.read' },
    { to: '/quotes', label: 'Quotes', icon: FileSpreadsheet, perm: 'quotes.read' },
    { to: '/customers', label: 'Customers', icon: Contact, perm: 'customers.read' },
    { to: '/orders', label: 'Orders', icon: Receipt, perm: 'orders.read' },
    { to: '/payments', label: 'Payments', icon: CreditCard, perm: 'payments.read' },
    { to: '/forms', label: 'Forms', icon: ClipboardList, perm: 'forms.read' },
  ] },
  { group: 'Administration', items: [
    { to: '/settings', label: 'Website settings', icon: Settings, perm: 'settings.read' },
    { to: '/users', label: 'Users', icon: UserCog, perm: 'users.read' },
    { to: '/roles', label: 'Roles & permissions', icon: ShieldCheck, perm: 'roles.read' },
    { to: '/audit', label: 'Audit log', icon: History, perm: 'audit.read' },
  ] },
];

export function RequireAuth({ children }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <Spinner label="Checking your session…" className="h-screen" />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <AdminLayout>{children}</AdminLayout>;
}

/** Route guard for a single permission (direct URL access is blocked too, not just hidden in the menu). */
export function Guard({ perm, children }) {
  const { can } = useAuth();
  if (!can(perm)) return <div className="card p-8 text-center"><ShieldCheck className="mx-auto mb-2 text-slate-300" size={36} /><p className="font-semibold">You don’t have access to this area</p><p className="mt-1 text-sm text-slate-500">Ask a Super Admin to grant “{perm}” to your role.</p></div>;
  return children;
}

function AdminLayout({ children }) {
  const { user, logout, can } = useAuth();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav aria-label="CMS" className="space-y-5">
      {NAV.map((g) => {
        const items = g.items.filter((i) => can(i.perm));
        if (!items.length) return null;
        return (
          <div key={g.group}>
            <p className="mb-1.5 px-3 text-[0.7rem] font-semibold tracking-wider text-white/40 uppercase">{g.group}</p>
            <ul className="space-y-0.5">
              {items.map((i) => (
                <li key={i.to}>
                  <NavLink to={i.to} end={i.end} onClick={() => setOpen(false)} className={({ isActive }) => cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/6 hover:text-white')}>
                    <i.icon size={17} /> {i.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[250px_1fr]">
      <a href="#cms-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <aside className={cn('fixed inset-y-0 left-0 z-40 w-64 overflow-y-auto bg-brand-900 p-4 transition-transform lg:sticky lg:top-0 lg:h-screen lg:w-auto lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5"><img src="/media/brand/logo.svg" alt="" className="h-10 w-10" /><span className="text-sm leading-tight font-bold text-white">All in One<br /><span className="font-medium text-white/60">Website CMS</span></span></Link>
          <button type="button" className="btn btn-icon text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        {nav}
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-8">
          <button type="button" className="btn btn-ghost btn-icon lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><MenuIcon size={20} /></button>
          <a href={SITE} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm ml-auto"><ExternalLink size={15} /> View website</a>
          <Link to="/profile" className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-100">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">{user.name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</span>
            <span className="hidden text-sm leading-tight sm:block"><span className="block font-semibold text-ink">{user.name}</span><span className="text-xs text-slate-500">{user.roleName}</span></span>
          </Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}><LogOut size={15} /> Sign out</button>
        </header>
        <main id="cms-main" className="mx-auto max-w-[1400px] p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
export { SITE };
