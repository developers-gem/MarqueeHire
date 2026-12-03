import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Quotes } from '@/admin/pages/Sales.jsx';

export default function Page() {
  return <Guard perm="quotes.read"><Quotes /></Guard>;
}
