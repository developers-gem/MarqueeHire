import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import Dashboard from '@/admin/pages/Dashboard.jsx';

export default function Page() {
  return <Guard perm="dashboard.read"><Dashboard /></Guard>;
}
