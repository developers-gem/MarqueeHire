import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { QuoteEditor } from '@/admin/pages/Sales.jsx';

export default function Page() {
  return <Guard perm="quotes.read"><QuoteEditor /></Guard>;
}
