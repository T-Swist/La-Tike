import { randomInt } from 'crypto';

// Crockford-style: no letters that read like digits.
const SUFFIX_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/**
 * "Afrobeats Night: Monrovia!" -> "afrobeats-night-monrovia-7k2q". The random
 * suffix keeps slugs unique without a lookup; slugs are set once at creation.
 */
export function makeSlug(text: string): string {
  const base = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  const suffix = Array.from(
    { length: 4 },
    () => SUFFIX_ALPHABET[randomInt(SUFFIX_ALPHABET.length)],
  ).join('');
  return base ? `${base}-${suffix}` : suffix;
}
