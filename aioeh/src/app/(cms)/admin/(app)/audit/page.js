import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Audit } from '@/admin/pages/Admin.jsx';

export default function Page() {
  return <Guard perm="audit.read"><Audit /></Guard>;
}
