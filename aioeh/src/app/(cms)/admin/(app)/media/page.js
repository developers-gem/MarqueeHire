import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { MediaPage } from '@/admin/pages/Site.jsx';

export default function Page() {
  return <Guard perm="media.read"><MediaPage /></Guard>;
}
