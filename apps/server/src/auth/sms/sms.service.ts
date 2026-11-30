import { Injectable, Logger } from '@nestjs/common';

/** Injection token for the SMS sender chosen by SMS_PROVIDER. */
export const SMS_SERVICE = Symbol('SMS_SERVICE');

export interface SmsService {
  /** `to` is E.164. Resolves once the provider accepted the message. */
  send(to: string, text: string): Promise<void>;
}

/**
 * Development only: writes the message to the server log instead of sending it,
 * so sign-in codes can be read from the terminal (decision D4). The phone is
 * masked to its last 3 digits. The env schema refuses this provider in production.
 */
@Injectable()
export class ConsoleSmsService implements SmsService {
  private readonly logger = new Logger('SMS');

  async send(to: string, text: string): Promise<void> {
    this.logger.log(`to ***${to.slice(-3)}: ${text}`);
  }
}
