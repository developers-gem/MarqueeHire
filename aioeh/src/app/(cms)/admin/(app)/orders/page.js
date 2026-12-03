import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Orders } from '@/admin/pages/Ops.jsx';

export default function Page() {
  return <Guard perm="orders.read"><Orders /></Guard>;
}
