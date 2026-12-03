import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Settings } from '@/admin/pages/Site.jsx';

export default function Page() {
  return <Guard perm="settings.read"><Settings /></Guard>;
}
