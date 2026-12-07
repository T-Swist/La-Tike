import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@latike/types';
import { RedisService } from '../../redis/redis.service';

// INCR, set the window on the first hit, and read the TTL, in one round trip.
const HIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('TTL', KEYS[1])}
`;

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
}

/** Fixed-window counters in Redis. Reused later for checkout, promo codes and ticket lookups. */
@Injectable()
export class RateLimitService {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const [count, ttl] = (await this.redis.client.eval(HIT, 1, key, windowSeconds)) as [
      number,
      number,
    ];
    return { allowed: count <= limit, count, retryAfterSeconds: Math.max(ttl, 1) };
  }

  /** Counts a hit and throws a 429 with `message` when the limit is passed. */
  async enforce(key: string, limit: number, windowSeconds: number, message: string): Promise<void> {
    const result = await this.hit(key, limit, windowSeconds);
    if (!result.allowed) throw tooManyRequests(message);
  }

  async reset(key: string): Promise<void> {
    await this.redis.client.del(key);
  }

  async lock(key: string, seconds: number): Promise<void> {
    await this.redis.client.set(key, '1', 'EX', seconds);
  }

  async isLocked(key: string): Promise<boolean> {
    return (await this.redis.client.exists(key)) === 1;
  }
}

export function tooManyRequests(message: string): HttpException {
  return new HttpException(
    { errorCode: ErrorCode.TOO_MANY_REQUESTS, message },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
