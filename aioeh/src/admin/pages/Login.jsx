'use client';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate, Link } from '@/admin/lib/nav.jsx';
import { useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [error, setError] = useState(null);
  const { register, handleSubmit, formState: { isSubmitting, errors } } = useForm({ defaultValues: { email: '', password: '' } });
  if (user) return <Navigate to={loc.state?.from || '/'} replace />;
  const onSubmit = async (v) => {
    setError(null);
    const r = await login(v.email, v.password);
    if (r.ok) nav(loc.state?.from || '/', { replace: true });
    else setError(r.error.message);
  };
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-900 to-brand-700 p-4">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="card w-full max-w-sm p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3"><img src="/media/brand/logo.svg" alt="" className="h-12 w-12" /><div><h1 className="text-lg font-bold">Website CMS</h1><p className="text-sm text-slate-500">All in One Event Hire</p></div></div>
        {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" className="input" aria-invalid={errors.email ? 'true' : undefined} {...register('email', { required: 'Enter your email' })} />
        {errors.email && <p className="error">{errors.email.message}</p>}
        <label className="label mt-4" htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" className="input" aria-invalid={errors.password ? 'true' : undefined} {...register('password', { required: 'Enter your password' })} />
        {errors.password && <p className="error">{errors.password.message}</p>}
        <button type="submit" className="btn btn-primary mt-6 h-10 w-full" disabled={isSubmitting}>{isSubmitting ? <Loader2 className="animate-spin" size={16} /> : <Lock size={15} />} Sign in</button>
        <p className="mt-4 text-center text-sm"><Link to="/forgot-password" className="text-brand-700 hover:underline">Forgot your password?</Link></p>
        {loc.state?.notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{loc.state.notice}</p>}
        <p className="mt-3 text-center text-xs text-slate-500">Accounts lock for 15 minutes after 5 failed attempts.</p>
      </form>
    </main>
  );
}
