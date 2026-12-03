import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Payments } from '@/admin/pages/PaymentsAdmin.jsx';

export default function Page() {
  return <Guard perm="payments.read"><Payments /></Guard>;
}
