import type {
  ApiSuccessResponse,
  AvailabilityRow,
  CheckoutInput,
  OrderDetail,
  OrderSummary,
  PayResult,
} from '@latike/types';
import { baseApi } from './baseApi';

const data = <T>(r: ApiSuccessResponse<T>) => r.data;

export const bookingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    availability: build.query<AvailabilityRow[], string>({
      query: (slug) => `public/events/${encodeURIComponent(slug)}/availability`,
      transformResponse: data<AvailabilityRow[]>,
      providesTags: (_r, _e, slug) => [{ type: 'Availability', id: slug }],
    }),
    /** The key makes a retried request (e.g. after a dropped connection) return the same booking. */
    checkout: build.mutation<
      OrderDetail,
      { body: CheckoutInput; idempotencyKey: string; slug: string }
    >({
      query: ({ body, idempotencyKey }) => ({
        url: 'checkout',
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
      transformResponse: data<OrderDetail>,
      invalidatesTags: (_r, _e, { slug }) => [
        { type: 'Availability', id: slug },
        { type: 'Orders', id: 'LIST' },
      ],
    }),
    myOrders: build.query<OrderSummary[], void>({
      query: () => 'me/orders',
      transformResponse: data<OrderSummary[]>,
      providesTags: [{ type: 'Orders', id: 'LIST' }],
    }),
    myOrder: build.query<OrderDetail, string>({
      query: (id) => `me/orders/${id}`,
      transformResponse: data<OrderDetail>,
      providesTags: (_r, _e, id) => [{ type: 'Orders', id }],
    }),
    pay: build.mutation<PayResult, { id: string; provider: 'mock' }>({
      query: ({ id, provider }) => ({
        url: `orders/${id}/pay`,
        method: 'POST',
        body: { provider },
      }),
      transformResponse: data<PayResult>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Orders', id },
        { type: 'Orders', id: 'LIST' },
      ],
    }),
    cancelOrder: build.mutation<OrderDetail, string>({
      query: (id) => ({ url: `orders/${id}/cancel`, method: 'POST' }),
      transformResponse: data<OrderDetail>,
      invalidatesTags: (_r, _e, id) => [
        { type: 'Orders', id },
        { type: 'Orders', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useAvailabilityQuery,
  useCheckoutMutation,
  useMyOrdersQuery,
  useMyOrderQuery,
  usePayMutation,
  useCancelOrderMutation,
} = bookingApi;
