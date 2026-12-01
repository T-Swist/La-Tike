import type { ApiSuccessResponse, OrganizerApplicationInput, OrganizerStatus } from '@latike/types';
import { baseApi } from './baseApi';

export interface MyApplication {
  id: string;
  slug: string;
  name: string;
  status: OrganizerStatus;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export const organizerApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    myApplications: build.query<MyApplication[], void>({
      query: () => 'organizers/applications/mine',
      transformResponse: (r: ApiSuccessResponse<MyApplication[]>) => r.data,
      providesTags: ['Applications'],
    }),
    apply: build.mutation<MyApplication, OrganizerApplicationInput>({
      query: (body) => ({ url: 'organizers/applications', method: 'POST', body }),
      transformResponse: (r: ApiSuccessResponse<MyApplication>) => r.data,
      invalidatesTags: ['Applications'],
    }),
  }),
});

export const { useMyApplicationsQuery, useApplyMutation } = organizerApi;
