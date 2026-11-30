import { ForbiddenException } from '@nestjs/common';
import type { UserContext } from '../interfaces/user-context';

/**
 * The organizer every organizer-side query is filtered by: the one the
 * session works in, never an id from the URL or body. Rows of another
 * organizer then simply aren't found (404), so their existence isn't revealed.
 */
export function resolveOrganizerId(user: UserContext): string {
  if (!user.organizerId) {
    throw new ForbiddenException('Choose one of your organizers first, then try again.');
  }
  return user.organizerId;
}
