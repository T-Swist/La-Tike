import { validateEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5433/latike',
  REDIS_URL: 'redis://localhost:6381',
  JWT_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  TICKET_QR_SECRET: 'c'.repeat(32),
};

describe('validateEnv', () => {
  it('accepts a complete config and applies defaults', () => {
    const env = validateEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:3000, http://localhost:3002',
    });
    expect(env.PORT).toBe(3001);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000', 'http://localhost:3002']);
    expect(env.CORS_WILDCARD_DOMAINS).toEqual([]);
  });

  it.each(['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'TICKET_QR_SECRET'])(
    'refuses to start without %s, in development too',
    (key) => {
      const raw: Record<string, unknown> = { ...valid };
      delete raw[key];
      expect(() => validateEnv(raw)).toThrow(key);
    },
  );

  it('refuses short and placeholder secrets', () => {
    expect(() => validateEnv({ ...valid, JWT_SECRET: 'short' })).toThrow('at least 32');
    expect(() =>
      validateEnv({ ...valid, JWT_SECRET: 'change-me-change-me-change-me-change-me' }),
    ).toThrow('placeholder');
  });

  it('defaults sessions to 30 days and SMS to the console', () => {
    const env = validateEnv(valid);
    expect(env.SESSION_TTL_SECONDS).toBe(2_592_000);
    expect(env.SMS_PROVIDER).toBe('console');
  });

  it('refuses the console SMS provider in production', () => {
    expect(() =>
      validateEnv({
        ...valid,
        NODE_ENV: 'production',
        PORTAL_URL: 'https://portal.latike.com',
        WEB_URL: 'https://latike.com',
        PAYMENT_PROVIDERS: '',
      }),
    ).toThrow('SMS_PROVIDER');
  });

  it('defaults PORTAL_URL in development but requires it in production', () => {
    expect(validateEnv(valid).PORTAL_URL).toBe('http://localhost:3002');
    expect(() => validateEnv({ ...valid, NODE_ENV: 'production' })).toThrow('PORTAL_URL');
  });

  it('refuses the same secret for access and refresh tokens', () => {
    expect(() => validateEnv({ ...valid, JWT_REFRESH_SECRET: valid.JWT_SECRET })).toThrow('differ');
  });

  it('defaults payments to the mock provider, refuses unknown ones, and refuses mock in production', () => {
    expect(validateEnv(valid).PAYMENT_PROVIDERS).toEqual(['mock']);
    expect(() => validateEnv({ ...valid, PAYMENT_PROVIDERS: 'mock,paypal' })).toThrow(
      'PAYMENT_PROVIDERS',
    );
    const prod = {
      ...valid,
      NODE_ENV: 'production',
      PORTAL_URL: 'https://p.lr',
      WEB_URL: 'https://w.lr',
    };
    expect(() => validateEnv(prod)).toThrow('PAYMENT_PROVIDERS=mock');
  });
});
