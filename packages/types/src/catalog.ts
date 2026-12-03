import { z } from 'zod';
import type { Currency } from './money';
import { OrganizerModule } from './organizer-modules';
import { cappedArray } from './schema-helpers';

/**
 * Organizers, events, sessions and ticket types (Phase 3). The server
 * validates with these schemas and the portal forms use the same ones.
 * Money is integer minor units in the event's currency.
 */

export const OrganizerStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type OrganizerStatus = (typeof OrganizerStatus)[keyof typeof OrganizerStatus];

/** DRAFT -> PENDING_REVIEW -> PUBLISHED -> SALES_CLOSED -> ENDED -> ARCHIVED, plus CANCELLED. */
export const EventStatus = {
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  SALES_CLOSED: 'SALES_CLOSED',
  ENDED: 'ENDED',
  ARCHIVED: 'ARCHIVED',
  CANCELLED: 'CANCELLED',
} as const;
export type EventStatus = (typeof EventStatus)[keyof typeof EventStatus];

const text = (label: string, max: number, min = 1) =>
  z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(min, min > 1 ? `Use at least ${min} characters for ${label}.` : `Enter ${label}.`)
    .max(max, `Keep ${label} to ${max} characters or fewer.`);

/** Optional text: an empty field is sent as null, which clears it. */
const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${label} to ${max} characters or fewer.`)
    .nullish()
    .transform((v) => (v ? v : null));

const email = z
  .string({ error: 'Enter an email address.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address, like name@example.com.' }).max(254));

const phone = z
  .string({ error: 'Enter a phone number.' })
  .trim()
  .min(4, 'Enter a phone number.')
  .max(24, 'Enter a valid phone number.');

const httpsUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => (v ? v : null))
    .refine(
      (v) => v === null || /^https:\/\/\S+$/.test(v),
      `Enter ${label} starting with https://.`,
    );

const isoDate = (label: string) =>
  z.iso.datetime({ offset: true, error: `Enter a valid date and time for ${label}.` });

const id = z.string().trim().min(1).max(64);

// ---------------------------------------------------------------- organizers

export const organizerApplicationSchema = z.object({
  name: text('the organizer name', 80, 2),
  description: optionalText('the description', 1000),
  contactPhone: phone,
  contactEmail: email,
  city: optionalText('the city', 60),
});
export type OrganizerApplicationInput = z.infer<typeof organizerApplicationSchema>;

export const organizerProfileSchema = organizerApplicationSchema.partial();
export type OrganizerProfileInput = z.infer<typeof organizerProfileSchema>;

export const reviewNoteSchema = z.object({ note: optionalText('the note', 500) });
export const rejectSchema = z.object({ note: text('a reason', 500, 3) });
export type RejectInput = z.infer<typeof rejectSchema>;
export const trustSchema = z.object({ trusted: z.boolean() });

// -------------------------------------------------------------------- venues

export const venueSchema = z.object({
  name: text('the venue name', 80),
  address: text('the address', 200),
  city: text('the city', 60),
  mapUrl: httpsUrl('a map link'),
});
export type VenueInput = z.infer<typeof venueSchema>;
export const venueUpdateSchema = venueSchema.partial();

// -------------------------------------------------------------------- events

// Field schemas carry no defaults: zod still applies a default inside
// .partial(), so an update that left a field out would reset it (e.g. a
// renamed online event would become in-person). Defaults go on create only.
const eventFields = z.object({
  title: text('the event title', 120, 3),
  summary: optionalText('the summary', 200),
  description: z.string().trim().max(5000, 'Keep the description to 5000 characters or fewer.'),
  categoryId: z.string({ error: 'Choose a category.' }).trim().min(1, 'Choose a category.').max(64),
  venueId: id.nullish().transform((v) => v ?? null),
  isOnline: z.boolean(),
  onlineUrl: httpsUrl('the online link'),
  currency: z.enum(['USD', 'LRD'], { error: 'Choose US dollars or Liberian dollars.' }),
  /** Paid tickets may be reserved now and paid in cash at the door. */
  allowPayAtDoor: z.boolean(),
});

export const eventCreateSchema = eventFields.extend({
  description: eventFields.shape.description.default(''),
  isOnline: z.boolean().default(false),
  allowPayAtDoor: z.boolean().default(false),
});
export type EventCreateInput = z.infer<typeof eventCreateSchema>;
export const eventUpdateSchema = eventFields.partial();
export type EventUpdateInput = z.infer<typeof eventUpdateSchema>;

export const cancelEventSchema = z.object({ reason: text('a reason', 500, 3) });

const sessionFields = z.object({
  startsAt: isoDate('the start'),
  endsAt: isoDate('the end'),
  label: optionalText('the label', 60),
});
const endsAfterStart = (s: { startsAt?: string; endsAt?: string }) =>
  !s.startsAt || !s.endsAt || new Date(s.endsAt) > new Date(s.startsAt);

export const sessionSchema = sessionFields.refine(endsAfterStart, {
  path: ['endsAt'],
  message: 'The end must be after the start.',
});
export type SessionInput = z.infer<typeof sessionSchema>;
export const sessionUpdateSchema = sessionFields.partial();
export const sessionsBulkSchema = z.object({
  sessions: cappedArray(sessionSchema, 50).refine((a) => a.length > 0, 'Add at least one date.'),
});
export type SessionsBulkInput = z.infer<typeof sessionsBulkSchema>;

const ticketTypeFields = z.object({
  name: text('the ticket name', 60),
  description: optionalText('the description', 300),
  sessionId: id.nullish().transform((v) => v ?? null),
  priceMinor: z
    .number({ error: 'Enter a price (0 for free).' })
    .int('Enter the price in cents.')
    .min(0, 'The price can’t be negative.')
    .max(100_000_000, 'That price is too high.'),
  capacity: z
    .number({ error: 'Enter how many tickets are available.' })
    .int()
    .min(1, 'Offer at least 1 ticket.')
    .max(100_000, 'Offer at most 100,000 tickets per date.'),
  salesStartAt: isoDate('the sales start')
    .nullish()
    .transform((v) => v ?? null),
  salesEndAt: isoDate('the sales end')
    .nullish()
    .transform((v) => v ?? null),
  minPerOrder: z.number().int().min(1).max(100),
  maxPerOrder: z.number().int().min(1).max(100),
  requiresApproval: z.boolean(),
  isHidden: z.boolean(),
});

export const ticketTypeSchema = ticketTypeFields
  .extend({
    minPerOrder: ticketTypeFields.shape.minPerOrder.default(1),
    maxPerOrder: ticketTypeFields.shape.maxPerOrder.default(10),
    requiresApproval: z.boolean().default(false),
    isHidden: z.boolean().default(false),
  })
  .refine((t) => t.maxPerOrder >= t.minPerOrder, {
    path: ['maxPerOrder'],
    message: 'The most per order must be at least the fewest per order.',
  })
  .refine(
    (t) => !t.salesStartAt || !t.salesEndAt || new Date(t.salesEndAt) > new Date(t.salesStartAt),
    {
      path: ['salesEndAt'],
      message: 'Sales must end after they start.',
    },
  );
export type TicketTypeInput = z.infer<typeof ticketTypeSchema>;
export const ticketTypeUpdateSchema = ticketTypeFields.partial();
export const ticketTypesBulkSchema = z.object({
  ticketTypes: cappedArray(ticketTypeSchema, 20).refine(
    (a) => a.length > 0,
    'Add at least one ticket type.',
  ),
});
export type TicketTypesBulkInput = z.infer<typeof ticketTypesBulkSchema>;

// ---------------------------------------------------------------------- team

const moduleList = cappedArray(
  z.enum(Object.values(OrganizerModule) as [OrganizerModule, ...OrganizerModule[]]),
  8,
);

export const teamInviteSchema = z.object({
  email,
  firstName: text('a first name', 80),
  lastName: text('a last name', 80),
  title: optionalText('the job title', 60),
  modules: moduleList,
});
export type TeamInviteInput = z.infer<typeof teamInviteSchema>;
export const teamUpdateSchema = z
  .object({ title: optionalText('the job title', 60), modules: moduleList })
  .partial();

export const switchOrganizerSchema = z.object({ organizerId: id });

// -------------------------------------------------------------------- public

export const publicEventsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().trim().max(60).optional(),
  city: z.string().trim().max(60).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  free: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type PublicEventsQuery = z.infer<typeof publicEventsQuerySchema>;

export interface PublicCategory {
  slug: string;
  name: string;
}

/** GET /public/categories: categories with ids, for filters and the event form. */
export interface CategoryOption extends PublicCategory {
  id: string;
}

/** An event in a list: only public fields. */
export interface PublicEventCard {
  slug: string;
  title: string;
  summary: string | null;
  category: PublicCategory;
  organizer: { slug: string; name: string };
  venueName: string | null;
  city: string | null;
  isOnline: boolean;
  /** ISO time of the next session still to come. */
  nextSessionAt: string;
  currency: Currency;
  /** Lowest listed price, or null when no ticket type is on sale publicly. */
  minPriceMinor: number | null;
  /** Highest listed price, so a card can say "Free – US$10.00" rather than just "Free". */
  maxPriceMinor: number | null;
}

export interface PublicEventDetail extends PublicEventCard {
  description: string;
  /** Paid tickets can be reserved now and paid in cash at the door. */
  allowPayAtDoor: boolean;
  timeZone: string;
  venue: { name: string; address: string; city: string; mapUrl: string | null } | null;
  sessions: Array<{ id: string; startsAt: string; endsAt: string; label: string | null }>;
  ticketTypes: Array<{
    id: string;
    name: string;
    description: string | null;
    priceMinor: number;
    sessionId: string | null;
    salesStartAt: string | null;
    salesEndAt: string | null;
    minPerOrder: number;
    maxPerOrder: number;
    requiresApproval: boolean;
  }>;
}

export interface PublicOrganizer {
  slug: string;
  name: string;
  description: string | null;
  city: string | null;
  events: PublicEventCard[];
}
