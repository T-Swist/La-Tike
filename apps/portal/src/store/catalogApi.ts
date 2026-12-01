import type {
  ApiSuccessResponse,
  CategoryOption,
  EventCreateInput,
  EventStatus,
  EventUpdateInput,
  OrganizerModule,
  OrganizerStatus,
  PaginatedResponse,
  SessionInput,
  TeamInviteInput,
  TicketTypeInput,
  VenueInput,
} from '@latike/types';
import type {
  AdminEventListItem,
  AdminOrganizer,
  EventDetail,
  OrganizerEventListItem,
  TeamMember,
  Venue,
  WithActivationLink,
} from '@/lib/api-types';
import { baseApi } from './baseApi';

const data = <T>(response: ApiSuccessResponse<T>) => response.data;

/** Organizer and admin catalog endpoints (Phase 3). */
export const catalogApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    categories: build.query<CategoryOption[], void>({
      query: () => 'public/categories',
      transformResponse: data<CategoryOption[]>,
      keepUnusedDataFor: 3600,
    }),

    // ------------------------------------------------------------ venues
    venues: build.query<Venue[], void>({
      query: () => 'organizer/venues',
      transformResponse: data<Venue[]>,
      providesTags: ['Venues'],
    }),
    createVenue: build.mutation<Venue, VenueInput>({
      query: (body) => ({ url: 'organizer/venues', method: 'POST', body }),
      transformResponse: data<Venue>,
      invalidatesTags: ['Venues'],
    }),

    // ------------------------------------------------------------ events
    myEvents: build.query<OrganizerEventListItem[], void>({
      query: () => 'organizer/events',
      transformResponse: data<OrganizerEventListItem[]>,
      providesTags: [{ type: 'Events', id: 'LIST' }],
    }),
    event: build.query<EventDetail, string>({
      query: (id) => `organizer/events/${id}`,
      transformResponse: data<EventDetail>,
      providesTags: (_r, _e, id) => [{ type: 'Events', id }],
    }),
    createEvent: build.mutation<EventDetail, EventCreateInput>({
      query: (body) => ({ url: 'organizer/events', method: 'POST', body }),
      transformResponse: data<EventDetail>,
      invalidatesTags: [{ type: 'Events', id: 'LIST' }],
    }),
    // Every change to an event returns the full event; the cache is updated from it.
    updateEvent: build.mutation<EventDetail, { id: string; body: EventUpdateInput }>({
      query: ({ id, body }) => ({ url: `organizer/events/${id}`, method: 'PATCH', body }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Events', id },
        { type: 'Events', id: 'LIST' },
      ],
    }),
    eventAction: build.mutation<
      EventDetail,
      { id: string; action: 'submit' | 'withdraw' | 'cancel' | 'archive'; reason?: string }
    >({
      query: ({ id, action, reason }) => ({
        url: `organizer/events/${id}/${action}`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Events', id },
        { type: 'Events', id: 'LIST' },
      ],
    }),
    addSessions: build.mutation<EventDetail, { id: string; sessions: SessionInput[] }>({
      query: ({ id, sessions }) => ({
        url: `organizer/events/${id}/sessions`,
        method: 'POST',
        body: { sessions },
      }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Events', id },
        { type: 'Events', id: 'LIST' },
      ],
    }),
    removeSession: build.mutation<EventDetail, { id: string; sessionId: string }>({
      query: ({ id, sessionId }) => ({
        url: `organizer/events/${id}/sessions/${sessionId}`,
        method: 'DELETE',
      }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Events', id },
        { type: 'Events', id: 'LIST' },
      ],
    }),
    addTicketTypes: build.mutation<EventDetail, { id: string; ticketTypes: TicketTypeInput[] }>({
      query: ({ id, ticketTypes }) => ({
        url: `organizer/events/${id}/ticket-types`,
        method: 'POST',
        body: { ticketTypes },
      }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Events', id },
        { type: 'Events', id: 'LIST' },
      ],
    }),
    removeTicketType: build.mutation<EventDetail, { id: string; ticketTypeId: string }>({
      query: ({ id, ticketTypeId }) => ({
        url: `organizer/events/${id}/ticket-types/${ticketTypeId}`,
        method: 'DELETE',
      }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Events', id },
        { type: 'Events', id: 'LIST' },
      ],
    }),

    // -------------------------------------------------------------- team
    team: build.query<TeamMember[], void>({
      query: () => 'organizer/team',
      transformResponse: data<TeamMember[]>,
      providesTags: ['Team'],
    }),
    invite: build.mutation<WithActivationLink & { userId: string }, TeamInviteInput>({
      query: (body) => ({ url: 'organizer/team', method: 'POST', body }),
      transformResponse: data<WithActivationLink & { userId: string }>,
      invalidatesTags: ['Team'],
    }),
    updateMember: build.mutation<
      void,
      { membershipId: string; modules?: OrganizerModule[]; title?: string | null }
    >({
      query: ({ membershipId, ...body }) => ({
        url: `organizer/team/${membershipId}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['Team'],
    }),
    removeMember: build.mutation<void, string>({
      query: (membershipId) => ({ url: `organizer/team/${membershipId}`, method: 'DELETE' }),
      invalidatesTags: ['Team'],
    }),

    // ------------------------------------------------------------- admin
    adminOrganizers: build.query<
      PaginatedResponse<AdminOrganizer>,
      { status: OrganizerStatus; page?: number }
    >({
      query: ({ status, page = 1 }) => `admin/organizers?status=${status}&page=${page}`,
      transformResponse: data<PaginatedResponse<AdminOrganizer>>,
      providesTags: [{ type: 'AdminOrganizers', id: 'LIST' }],
    }),
    adminOrganizer: build.query<AdminOrganizer, string>({
      query: (id) => `admin/organizers/${id}`,
      transformResponse: data<AdminOrganizer>,
      providesTags: (_r, _e, id) => [{ type: 'AdminOrganizers', id }],
    }),
    organizerDecision: build.mutation<
      AdminOrganizer | (WithActivationLink & { organizer: AdminOrganizer }),
      {
        id: string;
        action: 'approve' | 'reject' | 'suspend' | 'trust';
        note?: string;
        trusted?: boolean;
      }
    >({
      query: ({ id, action, note, trusted }) => ({
        url: `admin/organizers/${id}/${action}`,
        method: 'POST',
        body: action === 'trust' ? { trusted } : { note },
      }),
      transformResponse: data<
        AdminOrganizer | (WithActivationLink & { organizer: AdminOrganizer })
      >,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'AdminOrganizers', id },
        { type: 'AdminOrganizers', id: 'LIST' },
      ],
    }),
    adminEvents: build.query<
      PaginatedResponse<AdminEventListItem>,
      { status: EventStatus; page?: number }
    >({
      query: ({ status, page = 1 }) => `admin/events?status=${status}&page=${page}`,
      transformResponse: data<PaginatedResponse<AdminEventListItem>>,
      providesTags: [{ type: 'AdminEvents', id: 'LIST' }],
    }),
    adminEvent: build.query<EventDetail, string>({
      query: (id) => `admin/events/${id}`,
      transformResponse: data<EventDetail>,
      providesTags: (_r, _e, id) => [{ type: 'AdminEvents', id }],
    }),
    eventDecision: build.mutation<
      EventDetail,
      { id: string; action: 'approve' | 'reject'; note?: string }
    >({
      query: ({ id, action, note }) => ({
        url: `admin/events/${id}/${action}`,
        method: 'POST',
        body: { note },
      }),
      transformResponse: data<EventDetail>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'AdminEvents', id },
        { type: 'AdminEvents', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useCategoriesQuery,
  useVenuesQuery,
  useCreateVenueMutation,
  useMyEventsQuery,
  useEventQuery,
  useCreateEventMutation,
  useUpdateEventMutation,
  useEventActionMutation,
  useAddSessionsMutation,
  useRemoveSessionMutation,
  useAddTicketTypesMutation,
  useRemoveTicketTypeMutation,
  useTeamQuery,
  useInviteMutation,
  useUpdateMemberMutation,
  useRemoveMemberMutation,
  useAdminOrganizersQuery,
  useAdminOrganizerQuery,
  useOrganizerDecisionMutation,
  useAdminEventsQuery,
  useAdminEventQuery,
  useEventDecisionMutation,
} = catalogApi;
