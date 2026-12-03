'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Plus, Save, Trash2, KeyRound } from 'lucide-react';
import { api, apiError, unwrap } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { PageTitle, Spinner, StatusBadge, Modal, ErrorBox, formatDate, useToast, useConfirm, Pagination, cn } from '../components/ui/index.jsx';

// ---------------------------------------------------------------- users
function UserForm({ user, roles, onDone, onCancel }) {
  const isNew = !user;
  const { user: me } = useAuth();
  const [err, setErr] = useState(null);
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({ defaultValues: user ? { ...user, password: '' } : { name: '', email: '', role: 'content_manager', status: 'active', password: '' } });
  const submit = async (v) => {
    const body = { ...v, password: v.password || undefined };
    try { isNew ? await api.post('/users', body) : await api.put(`/users/${user.id}`, body); onDone(); } catch (e) { setErr(apiError(e)); }
  };
  const f = err?.fields || {};
  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-3">
      {err && !Object.keys(f).length && <ErrorBox error={err} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Name</span><input className="input" {...register('name')} aria-invalid={f.name ? 'true' : undefined} />{f.name && <span className="error">{f.name}</span>}</label>
        <label className="block"><span className="label">Email</span><input className="input" type="email" {...register('email')} aria-invalid={f.email ? 'true' : undefined} />{f.email && <span className="error">{f.email}</span>}</label>
        <label className="block"><span className="label">Role</span><select className="input" {...register('role')}>{roles.filter((r) => r.id !== 'super_admin' || me.role === 'super_admin').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className="block"><span className="label">Status</span><select className="input" {...register('status')}><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
      </div>
      <label className="block"><span className="label">{isNew ? 'Password' : 'New password (leave blank to keep)'}</span><input className="input" type="password" autoComplete="new-password" {...register('password')} aria-invalid={f.password ? 'true' : undefined} />{f.password ? <span className="error">{f.password}</span> : <span className="help">At least 12 characters. Changing a password or role signs the user out everywhere.</span>}</label>
      <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button><button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isNew ? 'Create user' : 'Save user'}</button></div>
    </form>
  );
}

export function Users() {
  const { can, user: me } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get('/users').then(unwrap) });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get('/roles').then(unwrap), enabled: can('roles.read') });
  const [editing, setEditing] = useState(null);
  if (users.isLoading) return <Spinner />;
  const roleList = roles.data || [{ id: 'content_manager', name: 'Content Manager' }];
  const done = () => { setEditing(null); qc.invalidateQueries({ queryKey: ['users'] }); toast('User saved'); };
  return (
    <>
      <PageTitle title="Users" subtitle="People who can sign in to the CMS." actions={can('users.write') && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Add user</button>} />
      <div className="card overflow-x-auto">
        <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Name</th><th className="table-th">Role</th><th className="table-th">Status</th><th className="table-th">Last sign-in</th><th className="table-th"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-slate-100">{users.data.map((u) => (
            <tr key={u.id}>
              <td className="table-td"><b>{u.name}</b>{u.id === me.id && <span className="badge ml-1 bg-brand-50 text-brand-700">you</span>}<p className="text-xs text-slate-500">{u.email}</p></td>
              <td className="table-td">{u.roleName || u.role}</td>
              <td className="table-td"><StatusBadge status={u.status} />{u.locked && <span className="badge ml-1 bg-red-50 text-red-600">locked</span>}</td>
              <td className="table-td text-slate-500">{formatDate(u.lastLoginAt, true)}</td>
              <td className="table-td"><div className="flex justify-end gap-1">
                {can('users.write') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(u)}>Edit</button>}
                {can('users.write') && u.locked && <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await api.post(`/users/${u.id}/unlock`); qc.invalidateQueries({ queryKey: ['users'] }); toast('Account unlocked'); }}>Unlock</button>}
                {can('users.write') && u.id !== me.id && u.status === 'active' && <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const r = await api.post(`/users/${u.id}/send-password-reset`).then(unwrap); toast(r.sent ? `Password reset link emailed to ${u.email}` : 'A reset link was sent recently — try again in a few minutes'); }}>Send reset link</button>}
                {can('users.delete') && u.id !== me.id && <button type="button" className="btn btn-ghost btn-icon text-red-600" aria-label={`Delete ${u.name}`} onClick={async () => { if (await confirm({ title: `Delete ${u.name}?`, message: 'They will be signed out immediately.', danger: true, confirmLabel: 'Delete user' })) { try { await api.delete(`/users/${u.id}`); qc.invalidateQueries({ queryKey: ['users'] }); toast('User deleted'); } catch (e) { toast(apiError(e).message, 'error'); } } }}><Trash2 size={15} /></button>}
              </div></td>
            </tr>))}</tbody></table>
      </div>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add user' : `Edit ${editing?.name}`}>
        {editing && <UserForm user={editing === 'new' ? null : editing} roles={roleList} onDone={done} onCancel={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- roles & permissions
export function Roles() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, isLoading } = useQuery({ queryKey: ['roles-full'], queryFn: () => api.get('/roles').then((r) => r.data) });
  const [sel, setSel] = useState('editor');
  const [perms, setPerms] = useState([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const role = data?.data.find((r) => r.id === sel);
  useEffect(() => { if (role) setPerms(role.permissions); }, [role]);
  if (isLoading) return <Spinner />;
  const { modules, actions } = data.meta;
  const editable = can('roles.write') && role?.id !== 'super_admin';
  const toggle = (p) => setPerms((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p]));
  const save = async () => { try { await api.put(`/roles/${sel}`, { name: role.name, description: role.description, permissions: perms }); qc.invalidateQueries({ queryKey: ['roles-full'] }); toast('Permissions saved — affected users are re-checked on their next request'); } catch (e) { toast(apiError(e).message, 'error'); } };
  return (
    <>
      <PageTitle title="Roles & permissions" subtitle="Control exactly which modules each role can view, edit, publish and delete." actions={can('roles.write') && <><button type="button" className="btn btn-secondary" onClick={() => setCreating(true)}><Plus size={15} /> New role</button>{editable && <button type="button" className="btn btn-primary" onClick={save}><Save size={15} /> Save permissions</button>}</>} />
      <div className="mb-4 flex flex-wrap gap-2">{data.data.map((r) => <button key={r.id} type="button" onClick={() => setSel(r.id)} aria-pressed={sel === r.id} className={cn('rounded-lg border px-3 py-2 text-left text-sm', sel === r.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white hover:border-slate-300')}><b>{r.name}</b><span className="block text-xs text-slate-500">{r.users} user(s){r.system ? ' · built-in' : ''}</span></button>)}</div>
      {role && <p className="mb-3 text-sm text-slate-600">{role.description}{role.id === 'super_admin' && ' The Super Admin role always has every permission.'}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full"><thead className="border-b border-slate-200 bg-slate-50"><tr><th className="table-th">Module</th>{actions.map((a) => <th key={a} className="table-th text-center">{a}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{Object.entries(modules).map(([m, label]) => (
            <tr key={m}><td className="table-td font-medium">{label}</td>{actions.map((a) => { const p = `${m}.${a}`; return <td key={a} className="table-td text-center"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={perms.includes(p)} disabled={!editable} onChange={() => toggle(p)} aria-label={`${label}: ${a}`} /></td>; })}</tr>
          ))}</tbody></table>
      </div>
      {role && !role.system && can('roles.delete') && <button type="button" className="btn btn-ghost mt-3 text-red-600" onClick={async () => { if (await confirm({ title: `Delete role ${role.name}?`, danger: true, confirmLabel: 'Delete role' })) { try { await api.delete(`/roles/${role.id}`); setSel('editor'); qc.invalidateQueries({ queryKey: ['roles-full'] }); } catch (e) { toast(apiError(e).message, 'error'); } } }}><Trash2 size={14} /> Delete role</button>}
      <Modal open={creating} onClose={() => setCreating(false)} title="New role" size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setCreating(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={async () => { try { const r = await api.post('/roles', { name: newName, permissions: ['dashboard.read'] }).then(unwrap); setCreating(false); setNewName(''); await qc.invalidateQueries({ queryKey: ['roles-full'] }); setSel(r.id); } catch (e) { toast(apiError(e).message, 'error'); } }}>Create</button></>}>
        <label className="block"><span className="label">Role name</span><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- audit log
export function Audit() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const [category, setCategory] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['audit', page, type, category], queryFn: () => api.get('/audit', { params: { page, entityType: type || undefined, category: category || undefined } }).then((r) => r.data), placeholderData: (p) => p });
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageTitle title="Audit log" subtitle="Every change made in the CMS: who, what and when." />
      <div className="mb-4 flex flex-wrap gap-2"><select className="input w-auto" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="Log"><option value="">Everything</option><option value="content">Content changes</option><option value="security">Security events (sign-ins, denials, resets, exports)</option></select>
      <select className="input w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Filter by area"><option value="">All areas</option>{['pages', 'sections', 'media', 'services', 'products', 'categories', 'posts', 'galleries', 'testimonials', 'faqs', 'team', 'caseStudies', 'jobs', 'redirects', 'menus', 'settings', 'forms', 'seo', 'enquiries', 'quotes', 'customers', 'orders', 'users', 'roles', 'security'].map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
      {isLoading ? <Spinner /> : (
        <div className="card">
          <ul className="divide-y divide-slate-100">{data.data.map((a) => (
            <li key={a.id} className="px-4 py-3 text-sm">
              <button type="button" className="w-full text-left" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id}>
                <p>{a.category === 'security' && <span className={cn('badge mr-1.5', a.level === 'alert' ? 'bg-red-100 text-red-700' : a.level === 'warn' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100')}>security</span>}<b>{a.actor?.name || a.actor?.email || 'system'}</b> — {a.summary}</p>
                <p className="text-xs text-slate-500">{formatDate(a.at, true)} · {a.action}{a.ip ? ` · ${a.ip}` : ''}</p>
              </button>
              {open === a.id && a.changes && <pre className="mt-2 max-h-64 overflow-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(a.changes, null, 2)}</pre>}
            </li>))}</ul>
          <Pagination page={data.meta.page} pages={data.meta.pages} onPage={setPage} />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- my profile
export function Profile() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const [err, setErr] = useState(null);
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm({ defaultValues: { name: user.name, currentPassword: '', newPassword: '' } });
  const submit = async (v) => {
    try {
      const r = await api.patch('/auth/me', { name: v.name, ...(v.newPassword ? { currentPassword: v.currentPassword, newPassword: v.newPassword } : {}) }).then(unwrap);
      setErr(null);
      if (r.reauthenticate) { toast('Password changed — please sign in again'); logout(); } else { toast('Profile saved'); reset({ ...v, currentPassword: '', newPassword: '' }); }
    } catch (e) { setErr(apiError(e)); }
  };
  return (
    <>
      <PageTitle title="My profile" subtitle={`${user.email} · ${user.roleName}`} />
      <form onSubmit={handleSubmit(submit)} className="card max-w-lg space-y-3 p-5" noValidate>
        {err && <ErrorBox error={err} />}
        <label className="block"><span className="label">Name</span><input className="input" {...register('name')} /></label>
        <p className="flex items-center gap-2 pt-2 font-semibold"><KeyRound size={16} /> Change password</p>
        <label className="block"><span className="label">Current password</span><input className="input" type="password" autoComplete="current-password" {...register('currentPassword')} /></label>
        <label className="block"><span className="label">New password</span><input className="input" type="password" autoComplete="new-password" {...register('newPassword')} /><span className="help">At least 12 characters. You’ll be signed out of all devices.</span></label>
        <button type="submit" className="btn btn-primary" disabled={isSubmitting}>Save</button>
      </form>
      <Sessions />
    </>
  );
}

function Sessions() {
  const { logout } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, refetch } = useQuery({ queryKey: ['sessions'], queryFn: () => api.get('/auth/sessions').then(unwrap) });
  return (
    <section className="card mt-6 max-w-2xl p-5" aria-labelledby="sessions-h">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 id="sessions-h" className="font-semibold">Where you’re signed in</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { if (await confirm({ title: 'Sign out everywhere?', message: 'All devices, including this one, will need to sign in again.', confirmLabel: 'Sign out everywhere' })) { await api.post('/auth/logout-all'); toast('Signed out of every device'); logout(); } }}>Sign out everywhere</button></div>
      <ul className="divide-y divide-slate-100 text-sm">{data?.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
          <span><b>{/Mobile|Android|iPhone/i.test(s.userAgent || '') ? 'Phone / tablet' : 'Computer'}</b>{s.current && <span className="badge ml-1.5 bg-brand-50 text-brand-700">this device</span>}<span className="block text-xs text-slate-500">{(s.userAgent || 'Unknown browser').slice(0, 80)} · {s.ip} · signed in {formatDate(s.startedAt, true)}</span></span>
          {!s.current && <button type="button" className="btn btn-ghost btn-sm text-red-600" onClick={async () => { await api.delete(`/auth/sessions/${s.id}`); refetch(); toast('Session signed out'); }}>Sign out</button>}
        </li>))}</ul>
    </section>
  );
}
