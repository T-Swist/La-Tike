import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { cappedArray } from '@latike/types';
import { ZodValidationPipe } from './zod-validation.pipe';

const schema = z.object({
  email: z.email('Enter a valid email address.'),
  items: cappedArray(
    z.object({ quantity: z.number().int().min(1, 'Choose at least 1 ticket.') }),
    3,
  ),
});

function fail(value: unknown) {
  try {
    new ZodValidationPipe(schema).transform(value);
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).getResponse() as { message: string; errors: unknown[] };
  }
  throw new Error('expected validation to fail');
}

describe('ZodValidationPipe', () => {
  it('returns the parsed value', () => {
    const value = { email: 'a@b.co', items: [{ quantity: 1 }] };
    expect(new ZodValidationPipe(schema).transform(value)).toEqual(value);
  });

  it('uses the only message as the sentence when one field fails', () => {
    const res = fail({ email: 'nope', items: [] });
    expect(res.message).toBe('Enter a valid email address.');
    expect(res.errors).toEqual([{ field: 'email', message: 'Enter a valid email address.' }]);
  });

  it('gives dotted paths and a general sentence when several fail', () => {
    const res = fail({ email: 'nope', items: [{ quantity: 0 }] });
    expect(res.message).toBe('Some details need fixing. Check the highlighted fields.');
    expect(res.errors).toContainEqual({
      field: 'items.0.quantity',
      message: 'Choose at least 1 ticket.',
    });
  });

  it('refuses an oversized array before validating any item', () => {
    const items = Array.from({ length: 10_000 }, () => ({ quantity: 'bad' }));
    const res = fail({ email: 'a@b.co', items });
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toMatchObject({ field: 'items' });
  });
});
