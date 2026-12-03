import type {
  ApiSuccessResponse,
  ScanInput,
  ScanOutcome,
  ScannedTicket,
  SessionStats,
} from '@latike/types';
import { baseApi } from './baseApi';

export interface DoorSession {
  id: string;
  startsAt: string;
  endsAt: string;
  label: string | null;
  event: { id: string; title: string; timeZone: string };
}

export type SearchHit = ScannedTicket & { paymentState: string };

const data = <T>(r: ApiSuccessResponse<T>) => r.data;

export const checkinApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    doorSessions: build.query<DoorSession[], void>({
      query: () => 'organizer/check-in/sessions',
      transformResponse: data<DoorSession[]>,
    }),
    doorStats: build.query<SessionStats, string>({
      query: (sessionId) => `organizer/check-in/sessions/${sessionId}/stats`,
      transformResponse: data<SessionStats>,
      providesTags: (_r, _e, id) => [{ type: 'DoorStats', id }],
    }),
    doorSearch: build.query<SearchHit[], { sessionId: string; q: string }>({
      query: ({ sessionId, q }) =>
        `organizer/check-in/sessions/${sessionId}/search?q=${encodeURIComponent(q)}`,
      transformResponse: data<SearchHit[]>,
      providesTags: (_r, _e, { sessionId }) => [{ type: 'DoorStats', id: sessionId }],
    }),
    scan: build.mutation<ScanOutcome, ScanInput>({
      query: (body) => ({ url: 'organizer/check-in/scan', method: 'POST', body }),
      transformResponse: data<ScanOutcome>,
      invalidatesTags: (_r, _e, { sessionId }) => [{ type: 'DoorStats', id: sessionId }],
    }),
    undoCheckIn: build.mutation<
      ScannedTicket,
      { ticketId: string; sessionId: string; reason: string }
    >({
      query: ({ ticketId, reason }) => ({
        url: `organizer/check-in/tickets/${ticketId}/undo`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: data<ScannedTicket>,
      invalidatesTags: (_r, _e, { sessionId }) => [{ type: 'DoorStats', id: sessionId }],
    }),
  }),
});

export const {
  useDoorSessionsQuery,
  useDoorStatsQuery,
  useDoorSearchQuery,
  useScanMutation,
  useUndoCheckInMutation,
} = checkinApi;
