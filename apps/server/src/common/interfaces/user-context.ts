import type { AppContext, AuthMembership, PlatformRole } from '@latike/types';
import type { Request } from 'express';

/**
 * The caller, rebuilt from the database on every request (JwtAuthGuard), so a
 * removed membership or module takes effect at once, not when the token expires.
 */
export interface UserContext {
  userId: string;
  sid: string;
  email: string | null;
  phone: string | null;
  firstName: string;
  lastName: string;
  /** The role this session acts as. Authorization uses `memberships`, not this. */
  role: PlatformRole;
  /** The organizer this session works in. Organizer-side queries filter by it. */
  organizerId: string | null;
  /** Active memberships only. */
  memberships: AuthMembership[];
  appContext: AppContext;
}

export interface AuthedRequest extends Request {
  user: UserContext;
  /** How the caller proved who they are; the CSRF guard needs to know. */
  authVia?: 'cookie' | 'bearer';
}
