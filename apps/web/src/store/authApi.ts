import type {
  ApiSuccessResponse,
  AuthResult,
  AuthUser,
  LoginInput,
  OtpRequestInput,
  OtpVerifyInput,
  RegisterInput,
} from '@latike/types';
import { baseApi } from './baseApi';

const unwrap = <T>(response: ApiSuccessResponse<T>) => response.data;

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    me: build.query<AuthUser, void>({
      query: () => 'auth/me',
      transformResponse: (response: ApiSuccessResponse<{ user: AuthUser }>) => response.data.user,
      providesTags: ['Me'],
    }),
    login: build.mutation<AuthResult, LoginInput>({
      query: (body) => ({ url: 'auth/login', method: 'POST', body }),
      transformResponse: unwrap<AuthResult>,
    }),
    register: build.mutation<AuthResult, RegisterInput>({
      query: (body) => ({ url: 'auth/register', method: 'POST', body }),
      transformResponse: unwrap<AuthResult>,
    }),
    requestOtp: build.mutation<{ sent: true }, OtpRequestInput>({
      query: (body) => ({ url: 'auth/otp/request', method: 'POST', body }),
      transformResponse: unwrap<{ sent: true }>,
    }),
    verifyOtp: build.mutation<AuthResult, OtpVerifyInput>({
      query: (body) => ({ url: 'auth/otp/verify', method: 'POST', body }),
      transformResponse: unwrap<AuthResult>,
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
  useRegisterMutation,
  useRequestOtpMutation,
  useVerifyOtpMutation,
  useLogoutMutation,
  useLogoutAllMutation,
} = authApi;
