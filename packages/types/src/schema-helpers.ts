import { z } from 'zod';

/**
 * An array whose length is checked before any item is validated. A client
 * can't make the server validate (and build errors for) thousands of bad
 * items. Use this for every array in a request schema.
 */
export function cappedArray<T extends z.ZodType>(item: T, max: number) {
  return z
    .array(z.unknown())
    .max(max, `You can send at most ${max} items at once.`)
    .pipe(z.array(item));
}
