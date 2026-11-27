import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { FieldError } from '@latike/types';

/** Every failed constraint as `{ field, message }`, with dotted paths for nested DTOs. */
export function toFieldErrors(errors: ValidationError[], parentPath = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parentPath ? `${parentPath}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((message) => ({
      field,
      message: parentPath ? `${parentPath}.${message}` : message,
    }));
    return [...own, ...toFieldErrors(error.children ?? [], field)];
  });
}

/**
 * The stock ValidationPipe, plus `errors: [{ field, message }]` so forms can
 * show each message next to its field. `message` stays exactly what the stock
 * pipe builds (the exception filter joins it into one string).
 */
export class AppValidationPipe extends ValidationPipe {
  public createExceptionFactory() {
    return (validationErrors: ValidationError[] = []) => {
      if (this.isDetailedOutputDisabled) {
        return new BadRequestException();
      }
      return new BadRequestException({
        message: this.flattenValidationErrors(validationErrors),
        errors: toFieldErrors(validationErrors),
      });
    };
  }
}
