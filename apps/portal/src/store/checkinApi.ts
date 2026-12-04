import type {
  ApiSuccessResponse,
  RegisterDeviceInput,
  RosterEntry,
  ScanInput,
  ScanOutcome,
  ScannedTicket,
  SessionStats,
  SyncInput,
  SyncReceipt,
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

export interface ScannerDevice {
  id: string;
  name: string;
  revokedAt: string | null;
  lastSyncAt: string | null;
  createdAt: string;
}

/** A scan gives up after this, so an offline-ready phone answers from its own list instead. */
const SCAN_TIMEOUT_MS = 6000;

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
      query: (body) => ({
        url: 'organizer/check-in/scan',
        method: 'POST',
        body,
        timeout: SCAN_TIMEOUT_MS,
      }),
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

    // Offline scanning (5C)
    doorDevices: build.query<ScannerDevice[], void>({
      query: () => 'organizer/scanner-devices',
      transformResponse: data<ScannerDevice[]>,
      providesTags: ['DoorDevices'],
    }),
    registerDevice: build.mutation<ScannerDevice, RegisterDeviceInput>({
      query: (body) => ({ url: 'organizer/scanner-devices', method: 'POST', body }),
      transformResponse: data<ScannerDevice>,
      invalidatesTags: ['DoorDevices'],
    }),
    revokeDevice: build.mutation<unknown, string>({
      query: (id) => ({ url: `organizer/scanner-devices/${id}/revoke`, method: 'POST' }),
      invalidatesTags: ['DoorDevices'],
    }),
    doorRoster: build.query<RosterEntry[], { sessionId: string; deviceId: string }>({
      query: ({ sessionId, deviceId }) =>
        `organizer/check-in/sessions/${sessionId}/roster?deviceId=${encodeURIComponent(deviceId)}`,
      transformResponse: data<RosterEntry[]>,
      // The phone keeps its own copy; no need for a second one in memory.
      keepUnusedDataFor: 0,
    }),
    syncCheckIns: build.mutation<SyncReceipt[], SyncInput>({
      query: (body) => ({ url: 'organizer/check-in/sync', method: 'POST', body }),
      transformResponse: data<SyncReceipt[]>,
      invalidatesTags: ['DoorStats', 'DoorDevices'],
    }),
  }),
});

export const {
  useDoorSessionsQuery,
  useDoorStatsQuery,
  useDoorSearchQuery,
  useScanMutation,
  useUndoCheckInMutation,
  useDoorDevicesQuery,
  useRegisterDeviceMutation,
  useRevokeDeviceMutation,
  useLazyDoorRosterQuery,
  useSyncCheckInsMutation,
} = checkinApi;
