import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Forms } from '@/admin/pages/Site.jsx';

export default function Page() {
  return <Guard perm="forms.read"><Forms /></Guard>;
}
