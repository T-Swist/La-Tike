import { describe, expect, it } from 'vitest';
import { readAccessToken } from './session';

const token = (payload: object) =>
  `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;

describe('readAccessToken', () => {
  const now = 1_800_000_000_000;

  it('reads role and app from a live token', () => {
    expect(
      readAccessToken(token({ role: 'ORGANIZER_STAFF', ctx: 'portal', exp: now / 1000 + 60 }), now),
    ).toEqual({
      role: 'ORGANIZER_STAFF',
      ctx: 'portal',
    });
  });

  it('treats expired, malformed and missing tokens as absent', () => {
    expect(
      readAccessToken(token({ role: 'ATTENDEE', ctx: 'web', exp: now / 1000 - 1 }), now),
    ).toBeNull();
    expect(readAccessToken(token({ role: 'ATTENDEE', ctx: 'web' }), now)).toBeNull();
    expect(readAccessToken('not-a-jwt', now)).toBeNull();
    expect(readAccessToken('a.%%%.b', now)).toBeNull();
    expect(readAccessToken(undefined, now)).toBeNull();
  });
});
