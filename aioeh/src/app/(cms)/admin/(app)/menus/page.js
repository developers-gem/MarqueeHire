import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Menus } from '@/admin/pages/Site.jsx';

export default function Page() {
  return <Guard perm="menus.read"><Menus /></Guard>;
}
