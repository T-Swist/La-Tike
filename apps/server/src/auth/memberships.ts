import type { Prisma } from '@prisma/client';
import type { AuthMembership } from '@latike/types';

/**
 * The memberships that count: active, and either platform-wide or in an
 * APPROVED organizer. Suspending an organizer therefore takes away its team's
 * access on their next request. Shared by sign-in and the JWT guard.
 */
export const ACTIVE_MEMBERSHIPS = {
  memberships: {
    where: { isActive: true, OR: [{ organizerId: null }, { organizer: { status: 'APPROVED' } }] },
    orderBy: { assignedAt: 'desc' },
    include: { organizer: { select: { name: true } } },
  },
} satisfies Prisma.UserInclude;

export type UserWithMemberships = Prisma.UserGetPayload<{ include: typeof ACTIVE_MEMBERSHIPS }>;
type LoadedMembership = UserWithMemberships['memberships'][number];

export function toAuthMembership(m: LoadedMembership): AuthMembership {
  return {
    role: m.role,
    organizerId: m.organizerId,
    organizerName: m.organizer?.name ?? null,
    modules: m.modules,
    title: m.title,
  };
}
