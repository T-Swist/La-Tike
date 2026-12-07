import { BadRequestException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsEmail, IsInt, IsString, Min, ValidateNested } from 'class-validator';
import { AppValidationPipe } from './app-validation.pipe';

class Line {
  @IsInt()
  @Min(1)
  quantity: number;
}

class Body {
  @IsEmail()
  email: string;

  @IsString()
  name: string;

  @ValidateNested({ each: true })
  @Type(() => Line)
  lines: Line[];
}

const pipe = new AppValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

async function errorOf(value: unknown) {
  try {
    await pipe.transform(value, { type: 'body', metatype: Body });
  } catch (e) {
    return (e as BadRequestException).getResponse() as { message: string[]; errors: unknown[] };
  }
  throw new Error('expected validation to fail');
}

describe('AppValidationPipe', () => {
  it('adds field errors with dotted paths for nested items', async () => {
    const res = await errorOf({ email: 'nope', name: 'Ama', lines: [{ quantity: 0 }] });
    expect(res.errors).toEqual([
      { field: 'email', message: 'email must be an email' },
      { field: 'lines.0.quantity', message: 'lines.0.quantity must not be less than 1' },
    ]);
    expect(res.message).toContain('email must be an email');
  });

  it('refuses fields that are not in the DTO', async () => {
    const res = await errorOf({ email: 'a@b.co', name: 'Ama', lines: [], role: 'SUPER_ADMIN' });
    expect(res.errors).toEqual([{ field: 'role', message: 'property role should not exist' }]);
  });

  it('passes a valid body through', async () => {
    const body = { email: 'a@b.co', name: 'Ama', lines: [{ quantity: 2 }] };
    await expect(pipe.transform(body, { type: 'body', metatype: Body })).resolves.toMatchObject(
      body,
    );
  });
});
