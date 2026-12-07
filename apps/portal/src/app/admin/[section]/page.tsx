import { notFound } from 'next/navigation';
import { ComingSoon } from '@/components/ComingSoon';
import { ADMIN_NAV } from '@/lib/navigation';

// Every page in the sidebar exists from day one; each is replaced by a real
// page (a static route, which wins over this one) in the phase that builds it.
export const dynamicParams = false;

// Sections that have their own pages now (static routes win over this one).
const BUILT = new Set(['organizers', 'events']);

export function generateStaticParams() {
  return ADMIN_NAV.slice(1)
    .map((item) => item.href.split('/').pop()!)
    .filter((section) => !BUILT.has(section))
    .map((section) => ({ section }));
}

export default async function AdminSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const item = ADMIN_NAV.find((i) => i.href === `/admin/${section}`);
  if (!item) notFound();
  return <ComingSoon item={item} />;
}
