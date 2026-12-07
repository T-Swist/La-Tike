import { makeSlug } from './slug';

describe('makeSlug', () => {
  it('makes a readable, url-safe slug with a 4-character suffix', () => {
    expect(makeSlug('Afrobeats Night: Monrovia!')).toMatch(
      /^afrobeats-night-monrovia-[0-9a-z]{4}$/,
    );
    expect(makeSlug('Café Ñoño')).toMatch(/^cafe-nono-[0-9a-z]{4}$/);
  });

  it('still works when nothing usable is left, and keeps slugs short', () => {
    expect(makeSlug('!!!')).toMatch(/^[0-9a-z]{4}$/);
    expect(makeSlug('x'.repeat(200)).length).toBeLessThanOrEqual(65);
  });

  it('gives two events with the same title different slugs', () => {
    const slugs = new Set(Array.from({ length: 50 }, () => makeSlug('Gospel Concert')));
    expect(slugs.size).toBe(50);
  });
});
