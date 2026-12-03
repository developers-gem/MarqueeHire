// Signed-in area of the CMS: session check (redirects to /admin/login) and the admin navigation layout.
import { RequireAuth } from '@/admin/components/layout/AdminLayout.jsx';

export default function CmsAppLayout({ children }) {
  return <RequireAuth>{children}</RequireAuth>;
}
