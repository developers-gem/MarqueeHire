'use client';
import { Link } from '@/admin/lib/nav.jsx';

export function AdminNotFound() {
  return <div className="card p-8 text-center"><p className="font-semibold">Page not found</p><Link to="/" className="btn btn-secondary mt-3">Back to dashboard</Link></div>;
}
