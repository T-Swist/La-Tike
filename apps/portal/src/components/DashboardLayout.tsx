'use client';

import { LogOut, Menu, ShieldOff, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, cn, EmptyState, Spinner } from '@latike/ui';
import { Logo } from '@/components/Logo';
import { OrganizerSwitcher } from '@/components/OrganizerSwitcher';
import { useSignOut } from '@/hooks/useSignOut';
import { navItemFor, type NavItem } from '@/lib/navigation';
import { dashboardFor, type Dashboard } from '@/lib/routing';
import { useAppSelector } from '@/store/hooks';

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super admin',
  PLATFORM_ADMIN: 'Platform admin',
  SUPPORT: 'Support',
  ORGANIZER_OWNER: 'Owner',
  ORGANIZER_STAFF: 'Team member',
};

function Sidebar({
  items,
  open,
  onClose,
}: {
  items: NavItem[];
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const active = navItemFor(pathname, items);

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={onClose} aria-hidden />
      )}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-card transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Logo />
          <button type="button" className="lg:hidden" onClick={onClose} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 py-2">
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const Icon = item.icon;
              const current = item === active;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium',
                      current
                        ? 'bg-primary/15 text-foreground'
                        : 'text-foreground-secondary hover:bg-surface',
                    )}
                  >
                    <Icon className={cn('h-4 w-4', current && 'text-primary-text')} aria-hidden />
                    {item.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}

/**
 * The frame for both dashboards: sidebar (a drawer on phones), header, and
 * the page guard. `items` are all the area's pages; `canOpen` is the same
 * rule that filters the sidebar, applied to the page being opened.
 */
export function DashboardLayout<T extends NavItem>({
  area,
  items,
  canOpen,
  children,
}: {
  area: Dashboard;
  items: readonly T[];
  canOpen: (item: T) => boolean;
  children: ReactNode;
}) {
  const { isHydrated, user } = useAppSelector((s) => s.auth);
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const { signOut, isSigningOut } = useSignOut();
  const home = dashboardFor(user?.role);

  // Middleware routes fresh sessions; this covers sessions that ended or renewed into another role.
  useEffect(() => {
    if (!isHydrated) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (home !== area) router.replace(home ?? '/login');
  }, [isHydrated, user, home, area, pathname, router]);

  if (!isHydrated || !user || home !== area) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Loading your dashboard" />
      </div>
    );
  }

  const visible = items.filter(canOpen);
  const page = navItemFor(pathname, items);
  const allowed = !page || canOpen(page);
  const title = user.memberships.find((m) => m.organizerId === user.organizerId && m.title)?.title;

  return (
    <div className="min-h-screen bg-surface lg:flex">
      <Sidebar items={visible} open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-3 border-b border-border bg-card px-4">
          <button
            type="button"
            className="lg:hidden"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          {area === '/organizer' && <OrganizerSwitcher />}
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right text-sm leading-tight">
              <p className="font-semibold">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-foreground-muted">
                {title ?? ROLE_LABELS[user.role] ?? user.role}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={signOut}
              disabled={isSigningOut}
              aria-label="Sign out"
            >
              <LogOut className="h-5 w-5" />
            </Button>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">
          {allowed ? (
            children
          ) : (
            <EmptyState
              icon={<ShieldOff className="h-10 w-10" aria-hidden />}
              title="You don't have access to this page"
              description="Your team role doesn't include it. Ask the organizer's owner if you need it."
            />
          )}
        </main>
      </div>
    </div>
  );
}
