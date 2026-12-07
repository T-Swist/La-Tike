import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';
import type { FieldError } from '@latike/types';

/**
 * Validates a request part against a zod schema shared with the frontend
 * (`@latike/types`), so client and server enforce the same rules. Use
 * `cappedArray` from `@latike/types` for every array a client can send.
 *
 *   @Body(new ZodValidationPipe(checkoutSchema)) body: CheckoutInput
 */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const errors: FieldError[] = result.error.issues.map((issue) => ({
      field: issue.path.map(String).join('.'),
      message: issue.message,
    }));
    const message =
      errors.length === 1 && errors[0]
        ? errors[0].message
        : 'Some details need fixing. Check the highlighted fields.';
    throw new BadRequestException({ message, errors });
  }
}
