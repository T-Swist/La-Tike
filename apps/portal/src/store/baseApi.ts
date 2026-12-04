import { createApi } from '@reduxjs/toolkit/query/react';
import { createAuthenticatedBaseQuery } from '@latike/utils/client';

/** One API slice for the app; each area injects its endpoints in its own file. */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: createAuthenticatedBaseQuery('portal'),
  tagTypes: [
    'Me',
    'Venues',
    'Events',
    'Team',
    'AdminOrganizers',
    'AdminEvents',
    'Orders',
    'DoorStats',
    'DoorDevices',
  ],
  endpoints: () => ({}),
});
