'use client';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from '@/admin/lib/nav.jsx';
import { useForm } from 'react-hook-form';
import { Loader2, Mail, KeyRound } from 'lucide-react';
import { api, apiError } from '../lib/api.js';

const Shell = ({ title, children, onSubmit }) => (
  <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-900 to-brand-700 p-4">
    <form onSubmit={onSubmit} noValidate className="card w-full max-w-sm p-7 shadow-2xl">
      <div className="mb-6 flex items-center gap-3"><img src="/media/brand/logo.svg" alt="" className="h-12 w-12" /><div><h1 className="text-lg font-bold">{title}</h1><p className="text-sm text-slate-500">All in One Event Hire CMS</p></div></div>
      {children}
      <p className="mt-4 text-center text-sm"><Link to="/login" className="text-brand-700 hover:underline">Back to sign in</Link></p>
    </form>
  </main>
);

export function ForgotPassword() {
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const { register, handleSubmit, formState: { isSubmitting, errors } } = useForm({ defaultValues: { email: '' } });
  const submit = async (v) => {
    setError(null);
    try { setDone((await api.post('/auth/forgot-password', v)).data.data.message); } catch (e) { setError(apiError(e).message); }
  };
  return (
    <Shell title="Reset your password" onSubmit={handleSubmit(submit)}>
      {done ? <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{done}</p> : (
        <>
          <p className="mb-4 text-sm text-slate-600">Enter the email you sign in with and we’ll email you a link to choose a new password.</p>
          {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <label className="label" htmlFor="fp-email">Email</label>
          <input id="fp-email" type="email" autoComplete="username" className="input" aria-invalid={errors.email ? 'true' : undefined} {...register('email', { required: 'Enter your email' })} />
          {errors.email && <p className="error">{errors.email.message}</p>}
          <button type="submit" className="btn btn-primary mt-6 h-10 w-full" disabled={isSubmitting}>{isSubmitting ? <Loader2 className="animate-spin" size={16} /> : <Mail size={15} />} Email me a reset link</button>
        </>
      )}
    </Shell>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const token = sp.get('token') || '';
  const [error, setError] = useState(null);
  const { register, handleSubmit, watch, formState: { isSubmitting, errors } } = useForm({ defaultValues: { password: '', confirm: '' } });
  const submit = async (v) => {
    setError(null);
    try { await api.post('/auth/reset-password', { token, password: v.password }); nav('/login', { replace: true, state: { notice: 'Password changed — please sign in with your new password.' } }); } catch (e) { setError(apiError(e).message); }
  };
  return (
    <Shell title="Choose a new password" onSubmit={handleSubmit(submit)}>
      {!token ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">This link is incomplete. <Link className="underline" to="/forgot-password">Request a new one</Link>.</p> : (
        <>
          {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error} {/expired|invalid/i.test(error) && <Link className="underline" to="/forgot-password">Request a new link</Link>}</p>}
          <label className="label" htmlFor="rp-pw">New password</label>
          <input id="rp-pw" type="password" autoComplete="new-password" className="input" aria-invalid={errors.password ? 'true' : undefined} {...register('password', { required: 'Enter a new password', minLength: { value: 12, message: 'Use at least 12 characters' } })} />
          {errors.password ? <p className="error">{errors.password.message}</p> : <p className="help">At least 12 characters. You’ll be signed out of all devices.</p>}
          <label className="label mt-4" htmlFor="rp-pw2">Confirm new password</label>
          <input id="rp-pw2" type="password" autoComplete="new-password" className="input" aria-invalid={errors.confirm ? 'true' : undefined} {...register('confirm', { validate: (v) => v === watch('password') || 'Passwords do not match' })} />
          {errors.confirm && <p className="error">{errors.confirm.message}</p>}
          <button type="submit" className="btn btn-primary mt-6 h-10 w-full" disabled={isSubmitting}>{isSubmitting ? <Loader2 className="animate-spin" size={16} /> : <KeyRound size={15} />} Set new password</button>
        </>
      )}
    </Shell>
  );
}
