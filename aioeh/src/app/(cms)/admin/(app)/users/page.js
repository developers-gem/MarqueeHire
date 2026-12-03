import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Users } from '@/admin/pages/Admin.jsx';

export default function Page() {
  return <Guard perm="users.read"><Users /></Guard>;
}
