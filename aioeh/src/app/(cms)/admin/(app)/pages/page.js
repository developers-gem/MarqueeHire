import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import Pages from '@/admin/pages/Pages.jsx';

export default function Page() {
  return <Guard perm="pages.read"><Pages /></Guard>;
}
