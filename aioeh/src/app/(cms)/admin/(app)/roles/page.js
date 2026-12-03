import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Roles } from '@/admin/pages/Admin.jsx';

export default function Page() {
  return <Guard perm="roles.read"><Roles /></Guard>;
}
