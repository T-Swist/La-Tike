import { isAllowedOrigin, type OriginPolicy } from './origin';

const policy: OriginPolicy = {
  exact: ['http://localhost:3000'],
  wildcardDomains: ['latike.com'],
  isProduction: true,
};

describe('isAllowedOrigin', () => {
  it('allows exact origins', () => {
    expect(isAllowedOrigin('http://localhost:3000', policy)).toBe(true);
    expect(isAllowedOrigin('http://localhost:3001', policy)).toBe(false);
  });

  it('allows the wildcard domain and its subdomains over https in production', () => {
    expect(isAllowedOrigin('https://latike.com', policy)).toBe(true);
    expect(isAllowedOrigin('https://portal.latike.com', policy)).toBe(true);
    expect(isAllowedOrigin('http://portal.latike.com', policy)).toBe(false);
  });

  it('allows http wildcard matches outside production', () => {
    expect(isAllowedOrigin('http://portal.latike.com', { ...policy, isProduction: false })).toBe(
      true,
    );
  });

  it('is not fooled by look-alike hosts', () => {
    expect(isAllowedOrigin('https://evillatike.com', policy)).toBe(false);
    expect(isAllowedOrigin('https://latike.com.evil.io', policy)).toBe(false);
    expect(isAllowedOrigin('not a url', policy)).toBe(false);
  });
});
