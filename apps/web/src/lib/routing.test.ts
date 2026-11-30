import { describe, expect, it } from 'vitest';
import { decide, safeNext } from './routing';

const now = 1_800_000_000_000;
const token = (exp: number) =>
  `h.${Buffer.from(JSON.stringify({ role: 'ATTENDEE', ctx: 'web', exp })).toString('base64url')}.s`;
const live = token(now / 1000 + 600);
const expired = token(now / 1000 - 1);

describe('web routing', () => {
  it('sends visitors without a session from /account to sign-in, remembering where they were', () => {
    expect(decide('/account/tickets', {}, now)).toEqual({
      type: 'redirect',
      to: '/login?next=%2Faccount%2Ftickets',
    });
  });

  it('lets an expired access token through when a refresh cookie can renew it', () => {
    expect(decide('/account', { access: expired, refresh: 'r' }, now)).toEqual({ type: 'next' });
    expect(decide('/account', { access: expired }, now).type).toBe('redirect');
  });

  it('sends signed-in people from sign-in and sign-up to their account', () => {
    expect(decide('/login', { access: live }, now)).toEqual({ type: 'redirect', to: '/account' });
    expect(decide('/register', { access: live }, now)).toEqual({
      type: 'redirect',
      to: '/account',
    });
    expect(decide('/login', { access: expired, refresh: 'r' }, now)).toEqual({ type: 'next' });
  });

  it('leaves public pages alone', () => {
    expect(decide('/', {}, now)).toEqual({ type: 'next' });
  });

  it('only returns to same-site paths after sign-in', () => {
    expect(safeNext('/account')).toBe('/account');
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('/\\evil.example')).toBeNull();
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext(null)).toBeNull();
  });
});
