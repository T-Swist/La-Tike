import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt } from 'crypto';
import type { Env } from '../../config/env';
import { RedisService } from '../../redis/redis.service';
import { SMS_SERVICE, type SmsService } from '../sms/sms.service';
import { RateLimitService } from './rate-limit.service';

export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;

export type OtpCheck = 'ok' | 'invalid' | 'expired' | 'exhausted';

// KEYS: otp key. ARGV: code hash, consume (1/0), max attempts.
// A right code is deleted when consumed; a wrong one counts an attempt and
// the code is deleted at the limit.
const CHECK = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 'expired' end
local o = cjson.decode(raw)
if o.h == ARGV[1] then
  if ARGV[2] == '1' then redis.call('DEL', KEYS[1]) end
  return 'ok'
end
o.a = o.a + 1
if o.a >= tonumber(ARGV[3]) then
  redis.call('DEL', KEYS[1])
  return 'exhausted'
end
redis.call('SET', KEYS[1], cjson.encode(o), 'KEEPTTL')
return 'invalid'
`;

/**
 * Six-digit sign-in codes sent by SMS (brief override 4). Only an HMAC of the
 * code is stored, under `otp:{phone}`, for 5 minutes and 5 attempts. A new
 * code replaces the previous one.
 */
@Injectable()
export class OtpService {
  private readonly key: Buffer;

  constructor(
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(RateLimitService) private readonly rateLimit: RateLimitService,
    @Inject(SMS_SERVICE) private readonly sms: SmsService,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    // A key of its own, derived from the server secret, so a leaked Redis can't be brute-forced offline.
    this.key = createHmac('sha256', config.get('JWT_SECRET', { infer: true }))
      .update('latike-otp-v1')
      .digest();
  }

  /** `phone` must already be E.164. */
  async send(phone: string, ip: string): Promise<void> {
    await this.rateLimit.enforce(
      `rl:otp:phone:${phone}`,
      3,
      15 * 60,
      'Too many codes sent to this number. Wait 15 minutes and try again.',
    );
    await this.rateLimit.enforce(
      `rl:otp:ip:${ip}`,
      10,
      60 * 60,
      'Too many codes requested from this network. Try again in an hour.',
    );
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis.client.set(
      `otp:${phone}`,
      JSON.stringify({ h: this.hash(phone, code), a: 0 }),
      'EX',
      OTP_TTL_SECONDS,
    );
    await this.sms.send(
      phone,
      `Your La-Tike code is ${code}. It expires in 5 minutes. Don't share it with anyone.`,
    );
  }

  /** With `consume: false` a right code stays usable (the sign-up form still needs a name). */
  async check(phone: string, code: string, consume: boolean): Promise<OtpCheck> {
    return (await this.redis.client.eval(
      CHECK,
      1,
      `otp:${phone}`,
      this.hash(phone, code),
      consume ? '1' : '0',
      OTP_MAX_ATTEMPTS,
    )) as OtpCheck;
  }

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.key).update(`${phone}:${code}`).digest('hex');
  }
}
