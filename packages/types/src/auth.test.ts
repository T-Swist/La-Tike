import { describe, expect, it } from 'vitest';
import { loginSchema, otpVerifySchema, registerSchema } from './auth';

describe('auth schemas', () => {
  it('trims and lower-cases emails so sign-in matches how they are stored', () => {
    expect(loginSchema.parse({ email: '  Musu@Example.COM ', password: 'x' }).email).toBe(
      'musu@example.com',
    );
  });

  it('holds new passwords to 10–128 characters but accepts any existing one at sign-in', () => {
    const base = { email: 'a@b.co', firstName: 'A', lastName: 'B' };
    expect(registerSchema.safeParse({ ...base, password: 'short' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: 'x'.repeat(129) }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: 'ten chars!' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(true);
  });

  it('accepts exactly six digits as a code', () => {
    const ok = (code: string) => otpVerifySchema.safeParse({ phone: '0770123456', code }).success;
    expect(ok('012345')).toBe(true);
    expect(ok(' 012345 ')).toBe(true);
    expect(ok('12345')).toBe(false);
    expect(ok('12345a')).toBe(false);
  });
});
