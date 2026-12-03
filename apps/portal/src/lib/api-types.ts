import type {
  Currency,
  EventStatus,
  OrganizerModule,
  OrganizerStatus,
  PlatformRole,
} from '@latike/types';

// Shapes of the organizer and admin endpoints as the portal reads them.
// Dates arrive as ISO strings.

export interface Venue {
  id: string;
  name: string;
  address: string;
  city: string;
  mapUrl: string | null;
}

export interface EventSessionRow {
  id: string;
  startsAt: string;
  endsAt: string;
  label: string | null;
}

export interface TicketTypeRow {
  id: string;
  name: string;
  description: string | null;
  sessionId: string | null;
  priceMinor: number;
  capacity: number;
  salesStartAt: string | null;
  salesEndAt: string | null;
  minPerOrder: number;
  maxPerOrder: number;
  requiresApproval: boolean;
  isHidden: boolean;
}

export interface OrganizerEventListItem {
  id: string;
  slug: string;
  title: string;
  status: EventStatus;
  currency: Currency;
  isOnline: boolean;
  reviewNote: string | null;
  category: { slug: string; name: string };
  venue: { name: string; city: string } | null;
  sessions: Array<{ startsAt: string }>;
  _count: { sessions: number; ticketTypes: number };
}

export interface EventDetail {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string;
  categoryId: string;
  venueId: string | null;
  isOnline: boolean;
  allowPayAtDoor: boolean;
  onlineUrl: string | null;
  currency: Currency;
  timeZone: string;
  status: EventStatus;
  submittedAt: string | null;
  publishedAt: string | null;
  reviewNote: string | null;
  cancelReason: string | null;
  category: { id: string; slug: string; name: string };
  venue: Venue | null;
  sessions: EventSessionRow[];
  ticketTypes: TicketTypeRow[];
  organizer: {
    id: string;
    slug: string;
    name: string;
    isTrusted: boolean;
    status: OrganizerStatus;
  };
}

export interface TeamMember {
  id: string;
  role: PlatformRole;
  modules: OrganizerModule[];
  title: string | null;
  isActive: boolean;
  assignedAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    activated: boolean;
  };
}

export interface AdminOrganizer {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  contactPhone: string;
  contactEmail: string;
  city: string | null;
  status: OrganizerStatus;
  isTrusted: boolean;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  createdBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
  };
  _count: { events: number; memberships: number };
}

export interface AdminEventListItem {
  id: string;
  slug: string;
  title: string;
  status: EventStatus;
  currency: Currency;
  submittedAt: string | null;
  organizer: { id: string; name: string; isTrusted: boolean };
  category: { name: string };
  sessions: Array<{ startsAt: string }>;
}

/** Approve (organizer) and invite (team) return a link when the person has no password yet. */
export interface WithActivationLink {
  activationUrl: string | null;
}
