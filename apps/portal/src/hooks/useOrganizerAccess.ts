import { hasOrganizerAccess, type OrganizerAccess } from '@latike/types';
import { useAppSelector } from '@/store/hooks';

/**
 * Whether the signed-in user may use `access` in the organizer they work in:
 * the same rule as the server's ModulesGuard, used to hide buttons they
 * couldn't use anyway. The server still decides.
 */
export function useOrganizerAccess(access: OrganizerAccess): boolean {
  const user = useAppSelector((s) => s.auth.user);
  return !!user?.organizerId && hasOrganizerAccess(user.memberships, access, user.organizerId);
}
