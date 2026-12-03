import { Guard } from '@/admin/components/layout/AdminLayout.jsx';
import { Enquiries } from '@/admin/pages/Ops.jsx';

export default function Page() {
  return <Guard perm="enquiries.read"><Enquiries /></Guard>;
}
