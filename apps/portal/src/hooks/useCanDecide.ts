import { useAppSelector } from '@/store/hooks';

/** Platform admins (and super admins) approve and reject; support staff can only look. Mirrors the server's @Roles. */
export function useCanDecide(): boolean {
  const memberships = useAppSelector((s) => s.auth.user?.memberships ?? []);
  return memberships.some((m) => m.role === 'SUPER_ADMIN' || m.role === 'PLATFORM_ADMIN');
}
