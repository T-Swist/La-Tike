export const PlatformRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  PLATFORM_ADMIN: 'PLATFORM_ADMIN',
  SUPPORT: 'SUPPORT',
  ORGANIZER_OWNER: 'ORGANIZER_OWNER',
  ORGANIZER_STAFF: 'ORGANIZER_STAFF',
  ATTENDEE: 'ATTENDEE',
} as const;
export type PlatformRole = (typeof PlatformRole)[keyof typeof PlatformRole];

export const ADMIN_ROLES: readonly PlatformRole[] = [
  PlatformRole.SUPER_ADMIN,
  PlatformRole.PLATFORM_ADMIN,
  PlatformRole.SUPPORT,
];

export const ORGANIZER_ROLES: readonly PlatformRole[] = [
  PlatformRole.ORGANIZER_OWNER,
  PlatformRole.ORGANIZER_STAFF,
];

/** Which client is calling. Decides cookie names and whether tokens travel in the body. */
export const AppContext = {
  WEB: 'web',
  PORTAL: 'portal',
  MOBILE: 'mobile',
  SCANNER: 'scanner',
} as const;
export type AppContext = (typeof AppContext)[keyof typeof AppContext];
