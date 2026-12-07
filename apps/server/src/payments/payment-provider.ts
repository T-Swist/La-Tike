import type { Currency } from '@prisma/client';

/** What a provider needs to know to charge an order. */
export interface ChargeRequest {
  orderId: string;
  orderCode: string;
  amountMinor: number;
  currency: Currency;
}

/**
 * The provider's answer. Card-style providers settle at once ("succeeded");
 * mobile money waits for the buyer to approve on their phone ("pending") and
 * reports the result later through a webhook (D3).
 */
export type ChargeResult =
  | { status: 'succeeded'; providerReference: string; amountMinor: number; currency: Currency }
  | { status: 'pending'; providerReference: string; instructions: string };

/** A verified, provider-neutral "this was paid" message from a webhook. */
export interface PaymentNotice {
  orderId: string;
  providerReference: string;
  amountMinor: number;
  currency: Currency;
}

/**
 * Every way of taking money goes through this interface (decision D3):
 * mock (development), Stripe test mode and MTN MoMo Liberia (D12, later).
 * Cash at the door is recorded by staff and doesn't need a provider.
 */
export interface PaymentProvider {
  readonly id: string;
  createCharge(request: ChargeRequest): Promise<ChargeResult>;
  /**
   * Checks a webhook's signature against the raw body and returns what was
   * paid, or null when the signature is wrong or the message isn't a payment.
   */
  verifyWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentNotice | null;
}

/** Injection token for the list of enabled providers. */
export const PAYMENT_PROVIDERS = Symbol('PAYMENT_PROVIDERS');
