import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Customers } from '@/admin/pages/Sales.jsx';

export default function Page() {
  return <Guard perm="customers.read"><Customers /></Guard>;
}
