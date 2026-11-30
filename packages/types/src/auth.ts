import { z } from 'zod';
import type { OrganizerModule } from './organizer-modules';
import type { AppContext, PlatformRole } from './roles';

/**
 * Request bodies for /auth. The server validates with these and the web and
 * portal forms use the same ones, so a rule can't differ between them.
 * Phone numbers are checked and normalised to E.164 by the server
 * (normalizePhone in @latike/utils); here they are only bounded strings.
 */

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

const email = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address, like name@example.com.' }).max(254));

const password = z
  .string({ error: 'Enter your password.' })
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

const phone = z
  .string({ error: 'Enter your phone number.' })
  .trim()
  .min(4, 'Enter your phone number.')
  .max(24, 'Enter a valid phone number.');

const name = (label: string) =>
  z
    .string({ error: `Enter your ${label}.` })
    .trim()
    .min(1, `Enter your ${label}.`)
    .max(80, `Your ${label} can be at most 80 characters.`);

export const loginSchema = z.object({
  email,
  // Any length is accepted at sign-in so older passwords still work; only new ones follow the rule.
  password: z
    .string({ error: 'Enter your password.' })
    .min(1, 'Enter your password.')
    .max(PASSWORD_MAX),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  email,
  password,
  firstName: name('first name'),
  lastName: name('last name'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const otpRequestSchema = z.object({ phone });
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;

export const otpVerifySchema = z.object({
  phone,
  code: z
    .string({ error: 'Enter the 6-digit code.' })
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from the text message.'),
  // Needed only the first time a phone number signs in.
  firstName: name('first name').optional(),
  lastName: name('last name').optional(),
});
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

export const activateSchema = z.object({
  token: z.string({ error: 'This activation link is incomplete.' }).min(20).max(200),
  password,
});
export type ActivateInput = z.infer<typeof activateSchema>;

/** Mobile and scanner send this to /auth/refresh; web and portal use cookies. */
export const refreshBodySchema = z.object({
  sessionId: z.string().min(1).max(200),
  refreshToken: z.string().min(1).max(200),
});
export type RefreshBodyInput = z.infer<typeof refreshBodySchema>;

export interface AuthMembership {
  role: PlatformRole;
  organizerId: string | null;
  /** For the organizer switcher; null for platform roles. */
  organizerName: string | null;
  modules: OrganizerModule[];
  title: string | null;
}

/** What /auth/me and every sign-in return. */
export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  firstName: string;
  lastName: string;
  /** The role this session acts as; dashboards route on it. */
  role: PlatformRole;
  /** The organizer this session works in, if any. */
  organizerId: string | null;
  memberships: AuthMembership[];
}

/** Mobile and scanner get their tokens in the body (decision D5). */
export interface BodyTokens {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}

export interface AuthResult {
  user: AuthUser;
  tokens?: BodyTokens;
}

/** Answer to /auth/otp/verify for a new phone number that gave no name. */
export const NEEDS_NAME_FIELDS = ['firstName', 'lastName'] as const;

/** The contexts that can use phone sign-in and self sign-up. */
export const ATTENDEE_CONTEXTS: readonly AppContext[] = ['web', 'mobile'];
