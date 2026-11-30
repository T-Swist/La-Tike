import { ComingSoon } from '@/components/ComingSoon';
import { ADMIN_NAV } from '@/lib/navigation';

export default function AdminOverview() {
  return <ComingSoon item={ADMIN_NAV[0]!} />;
}
