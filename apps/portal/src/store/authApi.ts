import type {
  ActivateInput,
  ApiSuccessResponse,
  AuthResult,
  AuthUser,
  LoginInput,
} from '@latike/types';
import { baseApi } from './baseApi';

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    me: build.query<AuthUser, void>({
      query: () => 'auth/me',
      transformResponse: (response: ApiSuccessResponse<{ user: AuthUser }>) => response.data.user,
      providesTags: ['Me'],
    }),
    login: build.mutation<AuthResult, LoginInput>({
      query: (body) => ({ url: 'auth/login', method: 'POST', body }),
      transformResponse: (response: ApiSuccessResponse<AuthResult>) => response.data,
    }),
    activate: build.mutation<void, ActivateInput>({
      query: (body) => ({ url: 'auth/activate', method: 'POST', body }),
    }),
    switchOrganizer: build.mutation<AuthUser, string>({
      query: (organizerId) => ({
        url: 'auth/switch-organizer',
        method: 'POST',
        body: { organizerId },
      }),
      transformResponse: (response: ApiSuccessResponse<{ user: AuthUser }>) => response.data.user,
    }),
    logout: build.mutation<void, void>({ query: () => ({ url: 'auth/logout', method: 'POST' }) }),
    logoutAll: build.mutation<void, void>({
      query: () => ({ url: 'auth/logout-all', method: 'POST' }),
    }),
  }),
});

export const {
  useMeQuery,
  useLoginMutation,
  useActivateMutation,
  useLogoutMutation,
  useLogoutAllMutation,
  useSwitchOrganizerMutation,
} = authApi;
