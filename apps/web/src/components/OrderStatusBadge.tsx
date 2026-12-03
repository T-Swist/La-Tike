import type { OrderStatus, PaymentState } from '@latike/types';
import { Badge } from '@latike/ui';

const LABELS: Record<
  OrderStatus,
  { label: string; variant: 'success' | 'warning' | 'neutral' | 'error' | 'info' }
> = {
  CONFIRMED: { label: 'Confirmed', variant: 'success' },
  PENDING_PAYMENT: { label: 'Waiting for payment', variant: 'warning' },
  PENDING_APPROVAL: { label: 'Waiting for the organizer', variant: 'info' },
  EXPIRED: { label: 'Expired', variant: 'neutral' },
  CANCELLED: { label: 'Cancelled', variant: 'error' },
};

export function OrderStatusBadge({
  status,
  paymentState,
}: {
  status: OrderStatus;
  paymentState?: PaymentState;
}) {
  if (status === 'CONFIRMED' && paymentState === 'PAY_AT_DOOR')
    return <Badge variant="warning">Pay at the door</Badge>;
  const { label, variant } = LABELS[status];
  return <Badge variant={variant}>{label}</Badge>;
}
