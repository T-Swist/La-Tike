import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import type { Env } from '../config/env';
import type {
  ChargeRequest,
  ChargeResult,
  PaymentNotice,
  PaymentProvider,
} from './payment-provider';

export const MOCK_SIGNATURE_HEADER = 'x-mock-signature';

const noticeSchema = z.object({
  orderId: z.string().min(1),
  providerReference: z.string().min(1),
  amountMinor: z.number().int().positive(),
  currency: z.enum(['USD', 'LRD']),
});

/** The key mock webhooks are signed with, derived from the server secret. */
export function mockWebhookKey(jwtSecret: string): Buffer {
  return createHmac('sha256', jwtSecret).update('latike-mock-webhook-v1').digest();
}

/**
 * Development and tests only (refused in production by the env schema).
 * Charges succeed at once. Its webhook takes a JSON PaymentNotice signed with
 * HMAC-SHA256 in `x-mock-signature`, so the asynchronous path (how MoMo will
 * confirm) can be exercised without a real provider.
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly id = 'mock';
  private readonly key: Buffer;

  constructor(@Inject(ConfigService) config: ConfigService<Env, true>) {
    this.key = mockWebhookKey(config.get('JWT_SECRET', { infer: true }));
  }

  async createCharge(request: ChargeRequest): Promise<ChargeResult> {
    return {
      status: 'succeeded',
      providerReference: `mock_${randomUUID()}`,
      amountMinor: request.amountMinor,
      currency: request.currency,
    };
  }

  verifyWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentNotice | null {
    const given = headers[MOCK_SIGNATURE_HEADER];
    if (typeof given !== 'string') return null;
    const expected = createHmac('sha256', this.key).update(rawBody).digest('hex');
    const a = Buffer.from(given, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const parsed = noticeSchema.safeParse(JSON.parse(rawBody.toString('utf8')));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
}
