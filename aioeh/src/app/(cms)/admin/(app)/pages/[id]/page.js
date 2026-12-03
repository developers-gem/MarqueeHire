import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import PageEditor from '@/admin/pages/PageEditor.jsx';

export default function Page() {
  return <Guard perm="pages.read"><PageEditor /></Guard>;
}
