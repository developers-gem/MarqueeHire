// checks its own module permission (products.read, posts.read, …)
import { CollectionList } from '@/admin/pages/Collections.jsx';

export default function Page() {
  return <CollectionList />;
}
