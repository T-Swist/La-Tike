import type { ArgumentsHost } from '@nestjs/common';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { HttpExceptionFilter, readableFields } from './http-exception.filter';

function run(exception: unknown, url = '/api/v1/things?email=a@b.c') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ url, method: 'POST' }),
    }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return { status: status.mock.calls[0]?.[0] as number, body: json.mock.calls[0]?.[0] };
}

function prismaKnown(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('raw prisma text with ids', {
    code,
    clientVersion: 'test',
    meta,
  });
}

describe('HttpExceptionFilter', () => {
  let logError: jest.SpyInstance;
  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('maps an event lifecycle trigger refusal to a 409 without echoing the database text', () => {
    const fromTrigger = prismaKnown('P2010', {
      message: 'EVENT_CANCELLED: event 3f2a... is cancelled',
    });
    const { status, body } = run(fromTrigger);
    expect(status).toBe(409);
    expect(body.errorCode).toBe('EVENT_CANCELLED');
    expect(body.message).toBe(
      'This event was cancelled, so it can no longer be booked or changed.',
    );
    expect(JSON.stringify(body)).not.toContain('3f2a');

    const incomplete = run(new Error('EVENT_INCOMPLETE: event x needs a session'));
    expect(incomplete.status).toBe(409);
    expect(incomplete.body.errorCode).toBe('CONFLICT');
  });

  it('builds the contract shape and drops the query string from path', () => {
    const { status, body } = run(new BadRequestException('Pick a date in the future.'));
    expect(status).toBe(400);
    expect(body).toEqual({
      success: false,
      errorCode: 'BAD_REQUEST',
      message: 'Pick a date in the future.',
      timestamp: expect.any(String),
      path: '/api/v1/things',
    });
  });

  it('joins class-validator message arrays and passes field errors as VALIDATION_ERROR', () => {
    const errors = [{ field: 'email', message: 'email must be an email' }];
    const { status, body } = run(
      new BadRequestException({ message: ['email must be an email', 'name is required'], errors }),
    );
    expect(status).toBe(400);
    expect(body.errorCode).toBe('VALIDATION_ERROR');
    expect(body.message).toBe('email must be an email, name is required');
    expect(body.errors).toEqual(errors);
  });

  it('keeps a known domain errorCode raised by a service', () => {
    const { status, body } = run(
      new ConflictException({ errorCode: 'SOLD_OUT', message: 'VIP tickets just sold out.' }),
    );
    expect(status).toBe(409);
    expect(body.errorCode).toBe('SOLD_OUT');
    expect(body.message).toBe('VIP tickets just sold out.');
  });

  it('ignores an unknown errorCode', () => {
    const { body } = run(new ConflictException({ errorCode: 'MADE_UP', message: 'x' }));
    expect(body.errorCode).toBe('CONFLICT');
  });

  it.each([
    [new UnauthorizedException(), 401, 'Please sign in to continue.'],
    [new ForbiddenException(), 403, "Your account doesn't have permission to do this."],
    [
      new NotFoundException('Cannot POST /api/v1/nope'),
      404,
      'There is nothing at this address. Check the link and try again.',
    ],
  ])('replaces Nest default text (%#)', (exception, code, message) => {
    const { status, body } = run(exception);
    expect(status).toBe(code);
    expect(body.message).toBe(message);
  });

  it('keeps a specific 403 message written by a guard', () => {
    const { body } = run(
      new ForbiddenException('You need the "Refunds and payouts" module to do this.'),
    );
    expect(body.message).toBe('You need the "Refunds and payouts" module to do this.');
  });

  it('maps P2002 to 409 naming the fields a person typed, not ids', () => {
    const { status, body } = run(prismaKnown('P2002', { target: ['organizerId', 'phoneNumber'] }));
    expect(status).toBe(409);
    expect(body.errorCode).toBe('CONFLICT');
    expect(body.message).toBe('A record with this phone number already exists.');
  });

  it('reads P2002 fields from the pg driver adapter shape', () => {
    const { body } = run(
      prismaKnown('P2002', {
        driverAdapterError: { cause: { constraint: { fields: ['"email"'] } } },
      }),
    );
    expect(body.message).toBe('A record with this email already exists.');
  });

  it('maps P2025 to 404 and P2003 to 409 without echoing Prisma text', () => {
    const missing = run(prismaKnown('P2025'));
    expect(missing.status).toBe(404);
    expect(missing.body.message).not.toContain('prisma');

    const linked = run(prismaKnown('P2003'));
    expect(linked.status).toBe(409);
    expect(linked.body.message).toContain('linked to a record');
  });

  it('maps body-parser errors', () => {
    expect(run(Object.assign(new Error('x'), { type: 'entity.too.large' })).status).toBe(413);
    expect(run(Object.assign(new Error('x'), { type: 'entity.parse.failed' })).status).toBe(400);
  });

  it('hides unexpected errors behind a reference that is also logged', () => {
    const { status, body } = run(new Error('relation "users" does not exist at id 42'));
    expect(status).toBe(500);
    expect(body.errorCode).toBe('INTERNAL_SERVER_ERROR');
    expect(body.reference).toMatch(/^[0-9A-F]{8}$/);
    expect(body.message).toContain(body.reference);
    expect(body.message).not.toContain('users');
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining(`ref=${body.reference}`),
      expect.any(String),
    );
  });

  it('never echoes an explicit 500 message', () => {
    const { body } = run(new InternalServerErrorException('SQL: select * from secrets'));
    expect(body.message).not.toContain('SQL');
    expect(body.reference).toBeDefined();
  });

  it('keeps a deliberate 503 message, with a reference', () => {
    const { status, body } = run(
      new ServiceUnavailableException('The database is not reachable right now.'),
    );
    expect(status).toBe(503);
    expect(body.errorCode).toBe('SERVICE_UNAVAILABLE');
    expect(body.message).toBe('The database is not reachable right now.');
    expect(body.reference).toBeDefined();
  });
});

describe('readableFields', () => {
  it('turns column names into words and drops id columns', () => {
    expect(readableFields(['id', 'userId', 'event_id', 'ticketCode', 'phone_number'])).toEqual([
      'ticket code',
      'phone number',
    ]);
  });
});
