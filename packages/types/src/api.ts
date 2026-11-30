/** Every `errorCode` the API can send. Frontends branch on these, never on message text. */
export const ErrorCode = {
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  /** Signed in to the wrong app, e.g. an attendee-only account at the organizer portal. */
  WRONG_APP: 'WRONG_APP',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
  // Booking and ticketing
  SOLD_OUT: 'SOLD_OUT',
  HOLD_EXPIRED: 'HOLD_EXPIRED',
  SALES_NOT_OPEN: 'SALES_NOT_OPEN',
  SALES_CLOSED: 'SALES_CLOSED',
  EVENT_CANCELLED: 'EVENT_CANCELLED',
  EVENT_ENDED: 'EVENT_ENDED',
  ORDER_LIMIT_EXCEEDED: 'ORDER_LIMIT_EXCEEDED',
  TICKET_ALREADY_USED: 'TICKET_ALREADY_USED',
  TICKET_VOID: 'TICKET_VOID',
  PAYMENT_MISMATCH: 'PAYMENT_MISMATCH',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  // Phone sign-in
  OTP_INVALID: 'OTP_INVALID',
  OTP_EXPIRED: 'OTP_EXPIRED',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface FieldError {
  field: string;
  message: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  errorCode: ErrorCode;
  /** One sentence a person can act on. */
  message: string;
  errors?: FieldError[];
  /** Present on 500s: quote it to support to find the server log entry. */
  reference?: string;
  timestamp: string;
  path: string;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}
