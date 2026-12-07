import { createHmac } from 'crypto';
import type { ConfigService } from '@nestjs/config';
import { normalizeTicketCode } from '@latike/utils';
import {
  MOCK_SIGNATURE_HEADER,
  MockPaymentProvider,
  mockWebhookKey,
} from '../payments/mock.provider';
import { makeOrderCode, TicketTokens } from './ticket-tokens';

const config = {
  get: (key: string) => ({ TICKET_QR_SECRET: 'q'.repeat(40), JWT_SECRET: 'j'.repeat(40) })[key],
} as unknown as ConfigService<never, true>;

describe('TicketTokens', () => {
  const tokens = new TicketTokens(config);

  it('verifies its own tokens for the same date only', () => {
    const token = tokens.sign('ticket-1', 'session-1');
    expect(tokens.verify(token, 'session-1')).toBe('ticket-1');
    expect(tokens.verify(token, 'session-2')).toBeNull();
  });

  it('refuses tampered and malformed tokens', () => {
    const token = tokens.sign('ticket-1', 'session-1');
    expect(tokens.verify(token.replace('ticket-1', 'ticket-2'), 'session-1')).toBeNull();
    expect(tokens.verify(`${token}x`, 'session-1')).toBeNull();
    expect(tokens.verify('nonsense', 'session-1')).toBeNull();
  });
});

describe('order codes', () => {
  it('are LT- plus a valid ticket-style code people can read out', () => {
    const code = makeOrderCode();
    expect(code).toMatch(/^LT-[0-9A-Z]{9}$/);
    expect(normalizeTicketCode(code.slice(3))).toBe(code.slice(3));
  });
});

describe('MockPaymentProvider webhooks', () => {
  const provider = new MockPaymentProvider(config);
  const body = Buffer.from(
    JSON.stringify({ orderId: 'o1', providerReference: 'r1', amountMinor: 1500, currency: 'USD' }),
  );
  const sign = (raw: Buffer) =>
    createHmac('sha256', mockWebhookKey('j'.repeat(40)))
      .update(raw)
      .digest('hex');

  it('accepts a correctly signed notice', () => {
    expect(provider.verifyWebhook(body, { [MOCK_SIGNATURE_HEADER]: sign(body) })).toEqual({
      orderId: 'o1',
      providerReference: 'r1',
      amountMinor: 1500,
      currency: 'USD',
    });
  });

  it('refuses a missing or wrong signature, and a changed body', () => {
    expect(provider.verifyWebhook(body, {})).toBeNull();
    expect(provider.verifyWebhook(body, { [MOCK_SIGNATURE_HEADER]: 'a'.repeat(64) })).toBeNull();
    const changed = Buffer.from(body.toString().replace('1500', '1'));
    expect(provider.verifyWebhook(changed, { [MOCK_SIGNATURE_HEADER]: sign(body) })).toBeNull();
  });
});
