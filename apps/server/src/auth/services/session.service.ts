import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import type { AppContext, PlatformRole } from '@latike/types';
import type { Env } from '../../config/env';
import { RedisService } from '../../redis/redis.service';

export interface SessionData {
  uid: string;
  role: PlatformRole;
  organizerId: string | null;
  ctx: AppContext;
  createdAt: number;
  lastSeenAt: number;
  /** Token version, bumped on every refresh. */
  tv: number;
}

export type RefreshOutcome =
  | { status: 'ok'; session: SessionData; refreshToken: string }
  /** No such session (expired, logged out) or it belongs to another app. */
  | { status: 'missing' }
  /** The token didn't match. The session has been ended, because this looks like a stolen token. */
  | { status: 'revoked' };

/**
 * After a rotation the previous refresh token stays valid this long, so two
 * tabs refreshing at the same moment both succeed instead of the second one
 * looking like a stolen token.
 */
export const REFRESH_GRACE_MS = 30_000;

const sessKey = (sid: string) => `sess:${sid}`;
const rtKey = (sid: string) => `rt:${sid}`;
const userKey = (uid: string) => `user_sessions:${uid}`;

// KEYS: sess, rt, user_sessions. ARGV: given hash, new hash, ttl s, now ms, grace ms, context.
// Returns {1, session json} | {0} missing/other app | {-1} mismatch (session deleted here).
const ROTATE = `
local s = redis.call('GET', KEYS[1])
local r = redis.call('GET', KEYS[2])
if not s or not r then return {0} end
local sess = cjson.decode(s)
if sess.ctx ~= ARGV[6] then return {0} end
local rt = cjson.decode(r)
local now = tonumber(ARGV[4])
local ok = rt.hash == ARGV[1] or (rt.prev == ARGV[1] and now - rt.at < tonumber(ARGV[5]))
if not ok then
  redis.call('DEL', KEYS[1], KEYS[2])
  redis.call('SREM', KEYS[3], sess.sid)
  return {-1}
end
sess.tv = sess.tv + 1
sess.lastSeenAt = now
local out = cjson.encode(sess)
redis.call('SET', KEYS[1], out, 'EX', ARGV[3])
redis.call('SET', KEYS[2], cjson.encode({hash = ARGV[2], prev = rt.hash, at = now}), 'EX', ARGV[3])
redis.call('EXPIRE', KEYS[3], ARGV[3])
return {1, out}
`;

/** Redis-backed sessions: `sess:{sid}`, `rt:{sid}` (refresh token hash) and `user_sessions:{uid}`. */
@Injectable()
export class SessionService {
  private readonly ttl: number;

  constructor(
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    this.ttl = config.get('SESSION_TTL_SECONDS', { infer: true });
  }

  get ttlSeconds(): number {
    return this.ttl;
  }

  async create(
    uid: string,
    identity: { role: PlatformRole; organizerId: string | null },
    ctx: AppContext,
  ): Promise<{ sid: string; refreshToken: string }> {
    const sid = randomBytes(32).toString('hex');
    const refreshToken = randomBytes(32).toString('base64url');
    const now = Date.now();
    // sid is kept inside the JSON so the rotate script can remove it from the user's set.
    const session = { ...identity, uid, ctx, createdAt: now, lastSeenAt: now, tv: 1, sid };
    await this.redis.client
      .multi()
      .set(sessKey(sid), JSON.stringify(session), 'EX', this.ttl)
      .set(
        rtKey(sid),
        JSON.stringify({ hash: hash(refreshToken), prev: '', at: now }),
        'EX',
        this.ttl,
      )
      .sadd(userKey(uid), sid)
      .expire(userKey(uid), this.ttl)
      .exec();
    return { sid, refreshToken };
  }

  async get(sid: string): Promise<SessionData | null> {
    const raw = await this.redis.client.get(sessKey(sid));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SessionData;
    } catch {
      return null;
    }
  }

  /** Changes what the session acts as (organizer switching). Keeps its expiry. */
  async setIdentity(
    sid: string,
    identity: { role: PlatformRole; organizerId: string | null },
  ): Promise<boolean> {
    const session = await this.get(sid);
    if (!session) return false;
    await this.redis.client.set(
      sessKey(sid),
      JSON.stringify({ ...session, ...identity }),
      'KEEPTTL',
    );
    return true;
  }

  async rotate(sid: string, refreshToken: string, ctx: AppContext): Promise<RefreshOutcome> {
    const session = await this.get(sid);
    if (!session) return { status: 'missing' };
    const next = randomBytes(32).toString('base64url');
    const result = (await this.redis.client.eval(
      ROTATE,
      3,
      sessKey(sid),
      rtKey(sid),
      userKey(session.uid),
      hash(refreshToken),
      hash(next),
      this.ttl,
      Date.now(),
      REFRESH_GRACE_MS,
      ctx,
    )) as [number, string?];
    if (result[0] === 1 && result[1]) {
      return { status: 'ok', session: JSON.parse(result[1]) as SessionData, refreshToken: next };
    }
    return result[0] === -1 ? { status: 'revoked' } : { status: 'missing' };
  }

  async delete(sid: string): Promise<void> {
    const session = await this.get(sid);
    const tx = this.redis.client.multi().del(sessKey(sid), rtKey(sid));
    if (session) tx.srem(userKey(session.uid), sid);
    await tx.exec();
  }

  async deleteAllForUser(uid: string): Promise<void> {
    const sids = await this.redis.client.smembers(userKey(uid));
    const keys = sids.flatMap((sid) => [sessKey(sid), rtKey(sid)]);
    await this.redis.client.del(userKey(uid), ...keys);
  }
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
