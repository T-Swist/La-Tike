import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import type { AppContext, PlatformRole } from '@latike/types';
import type { Env } from '../../config/env';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const ISSUER = 'latike-api';
const AUDIENCE = 'latike-clients';

export interface AccessClaims {
  sub: string;
  sid: string;
  role: PlatformRole;
  ctx: AppContext;
}

/** Signs and checks the 15-minute access token (HS256, issuer and audience pinned). */
@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(@Inject(ConfigService) config: ConfigService<Env, true>) {
    this.key = new TextEncoder().encode(config.get('JWT_SECRET', { infer: true }));
  }

  sign(claims: AccessClaims): Promise<string> {
    return new SignJWT({ sid: claims.sid, role: claims.role, ctx: claims.ctx })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.key);
  }

  /** The claims, or null for anything expired, tampered with or malformed. */
  async verify(token: string): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null;
      return {
        sub: payload.sub,
        sid: payload.sid,
        role: payload.role as PlatformRole,
        ctx: payload.ctx as AppContext,
      };
    } catch {
      return null;
    }
  }
}
