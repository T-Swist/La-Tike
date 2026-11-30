import { SetMetadata } from '@nestjs/common';
import type { PlatformRole } from '@latike/types';

export const ROLES_KEY = 'roles';

/** The caller needs one of these roles in an active membership. SUPER_ADMIN always passes. */
export const Roles = (...roles: PlatformRole[]) => SetMetadata(ROLES_KEY, roles);
