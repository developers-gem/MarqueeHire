import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Seo } from '@/admin/pages/Site.jsx';

export default function Page() {
  return <Guard perm="seo.read"><Seo /></Guard>;
}
