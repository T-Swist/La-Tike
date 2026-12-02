import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { generateTicketCode } from '@latike/utils';
import type { Env } from '../config/env';

/** "LT-" plus a ticket-style code with a check symbol, e.g. LT-7KQ4M2XP9: easy to read out at the door. */
export const makeOrderCode = () => `LT-${generateTicketCode()}`;

/**
 * The QR payload on a ticket: `<ticketId>.<signature>`, signed with
 * TICKET_QR_SECRET over the ticket and its date. Computed, never stored, so a
 * database leak doesn't leak valid QR codes; scanners verify it (Phase 5).
 */
@Injectable()
export class TicketTokens {
  private readonly secret: string;

  constructor(@Inject(ConfigService) config: ConfigService<Env, true>) {
    this.secret = config.get('TICKET_QR_SECRET', { infer: true });
  }

  sign(ticketId: string, sessionId: string): string {
    return `${ticketId}.${this.signature(ticketId, sessionId)}`;
  }

  /** The ticket id when the token is genuine for this date, else null. */
  verify(token: string, sessionId: string): string | null {
    const [ticketId, given] = token.split('.');
    if (!ticketId || !given) return null;
    const a = Buffer.from(given);
    const b = Buffer.from(this.signature(ticketId, sessionId));
    return a.length === b.length && timingSafeEqual(a, b) ? ticketId : null;
  }

  private signature(ticketId: string, sessionId: string): string {
    return createHmac('sha256', this.secret).update(`${ticketId}.${sessionId}`).digest('base64url');
  }
}
