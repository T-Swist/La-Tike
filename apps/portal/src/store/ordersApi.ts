import type {
  ApiSuccessResponse,
  OrderDetail,
  OrderStatus,
  OrderSummary,
  PaginatedResponse,
  RecordPaymentInput,
} from '@latike/types';
import { baseApi } from './baseApi';

export interface Buyer {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
}

export type OrganizerOrderRow = OrderSummary & { buyer: Buyer };

export interface OrganizerOrder extends OrderDetail {
  buyer: Buyer;
  paymentMismatch: boolean;
  needsRefund: boolean;
  payments: Array<{
    provider: string;
    amountMinor: number;
    currency: OrderDetail['currency'];
    receiptNumber: string | null;
    paidAt: string;
  }>;
}

export interface OrderFilters {
  eventId?: string;
  status?: OrderStatus;
  q?: string;
  page?: number;
}

const data = <T>(r: ApiSuccessResponse<T>) => r.data;

export const ordersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    organizerOrders: build.query<PaginatedResponse<OrganizerOrderRow>, OrderFilters>({
      query: (filters) => {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(filters)) if (v) params.set(k, String(v));
        return `organizer/orders?${params.toString()}`;
      },
      transformResponse: data<PaginatedResponse<OrganizerOrderRow>>,
      providesTags: [{ type: 'Orders', id: 'LIST' }],
    }),
    organizerOrder: build.query<OrganizerOrder, string>({
      query: (id) => `organizer/orders/${id}`,
      transformResponse: data<OrganizerOrder>,
      providesTags: (_r, _e, id) => [{ type: 'Orders', id }],
    }),
    orderDecision: build.mutation<OrganizerOrder, { id: string; action: 'approve' | 'reject' }>({
      query: ({ id, action }) => ({ url: `organizer/orders/${id}/${action}`, method: 'POST' }),
      transformResponse: data<OrganizerOrder>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Orders', id },
        { type: 'Orders', id: 'LIST' },
      ],
    }),
    recordPayment: build.mutation<OrganizerOrder, { id: string } & RecordPaymentInput>({
      query: ({ id, ...body }) => ({
        url: `organizer/orders/${id}/record-payment`,
        method: 'POST',
        body,
      }),
      transformResponse: data<OrganizerOrder>,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Orders', id },
        { type: 'Orders', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useOrganizerOrdersQuery,
  useOrganizerOrderQuery,
  useOrderDecisionMutation,
  useRecordPaymentMutation,
} = ordersApi;
