import { SetMetadata } from '@nestjs/common';
import type { OrganizerModule } from '@latike/types';

export const MODULES_KEY = 'organizerModules';
export const BASE_ACCESS_KEY = 'organizerBaseAccess';

/** Organizer staff may call this handler only if they hold one of these modules. */
export const Modules = (...modules: OrganizerModule[]) => SetMetadata(MODULES_KEY, modules);

/** Any organizer staff member may call this handler (structural reads such as "list my events"). */
export const BaseAccess = () => SetMetadata(BASE_ACCESS_KEY, true);
