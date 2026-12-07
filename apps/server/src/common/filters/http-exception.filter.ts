import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import { ErrorCode, type ApiErrorResponse, type FieldError } from '@latike/types';
import { EVENT_ERROR_CODES, EVENT_MESSAGES, eventViolation } from '../../events/event-violation';

const KNOWN_CODES = new Set<string>(Object.values(ErrorCode));

/** What a person sees for anything we did not anticipate. The full error is logged under the same reference. */
export function unexpectedMessage(reference: string): string {
  return `Something went wrong on our side. Please try again. If it keeps happening, contact support and quote reference ${reference}.`;
}

/** Nest's default texts are replaced so a person always gets a sentence they can act on. */
const DEFAULT_MESSAGES: Partial<Record<number, string>> = {
  [HttpStatus.UNAUTHORIZED]: 'Please sign in to continue.',
  [HttpStatus.FORBIDDEN]: "Your account doesn't have permission to do this.",
  [HttpStatus.NOT_FOUND]: 'There is nothing at this address. Check the link and try again.',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Too many attempts. Please wait a few minutes and try again.',
};
const NEST_DEFAULT_TEXT =
  /^(Unauthorized|Forbidden( resource)?|Not Found|Cannot [A-Z]+ \S+|ThrottlerException.*|Too Many Requests)$/;

/** Field names from a unique violation: `meta.target` (classic engine) or the adapter's `constraint.fields`. */
function uniqueFields(meta: Record<string, unknown> | undefined): string[] {
  const target = meta?.target;
  if (Array.isArray(target)) return target.map(String);
  const adapter = meta?.driverAdapterError as
    { cause?: { constraint?: { fields?: unknown } } } | undefined;
  const fields = adapter?.cause?.constraint?.fields;
  return Array.isArray(fields) ? fields.map(String) : [];
}

/** "phoneNumber" -> "phone number". Id columns are dropped: nobody typed them. */
export function readableFields(fields: string[]): string[] {
  return fields
    .map((f) => f.replace(/^"|"$/g, ''))
    .filter((f) => !/(^id$|Id$|_id$)/.test(f))
    .map((f) =>
      f
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .toLowerCase(),
    );
}

interface Mapped {
  status: number;
  errorCode: ErrorCode;
  message: string;
  errors?: FieldError[];
}

function prismaError(exception: unknown): Mapped | null {
  if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) return null;
  switch (exception.code) {
    case 'P2002': {
      const fields = readableFields(uniqueFields(exception.meta));
      return {
        status: HttpStatus.CONFLICT,
        errorCode: ErrorCode.CONFLICT,
        message:
          fields.length > 0
            ? `A record with this ${fields.join(' and ')} already exists.`
            : 'This record already exists.',
      };
    }
    case 'P2025':
      return {
        status: HttpStatus.NOT_FOUND,
        errorCode: ErrorCode.NOT_FOUND,
        message:
          'This record no longer exists. It may have been removed. Refresh the page and try again.',
      };
    case 'P2003':
      return {
        status: HttpStatus.CONFLICT,
        errorCode: ErrorCode.CONFLICT,
        message:
          "This change can't be saved because it is linked to a record that is missing or still in use.",
      };
    default:
      return null;
  }
}

/** A refusal from an event lifecycle trigger. Its raw text has ids, so only the mapped sentence is sent. */
function lifecycleError(exception: unknown): Mapped | null {
  const code = eventViolation(exception);
  if (!code) return null;
  return {
    status: HttpStatus.CONFLICT,
    errorCode: EVENT_ERROR_CODES[code] ?? ErrorCode.CONFLICT,
    message: EVENT_MESSAGES[code],
  };
}

/** body-parser errors reach the filter as plain errors with a `type`. */
function bodyParserError(exception: unknown): Mapped | null {
  const type = (exception as { type?: unknown } | null)?.type;
  if (type === 'entity.too.large') {
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      errorCode: ErrorCode.PAYLOAD_TOO_LARGE,
      message: 'What you sent is too large. Try a smaller file or fewer items.',
    };
  }
  if (type === 'entity.parse.failed') {
    return {
      status: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.BAD_REQUEST,
      message: "The request couldn't be read. Refresh the page and try again.",
    };
  }
  return null;
}

function statusToCode(status: number): ErrorCode {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return ErrorCode.BAD_REQUEST;
    case HttpStatus.UNAUTHORIZED:
      return ErrorCode.UNAUTHORIZED;
    case HttpStatus.FORBIDDEN:
      return ErrorCode.FORBIDDEN;
    case HttpStatus.NOT_FOUND:
      return ErrorCode.NOT_FOUND;
    case HttpStatus.CONFLICT:
      return ErrorCode.CONFLICT;
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return ErrorCode.VALIDATION_ERROR;
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return ErrorCode.PAYLOAD_TOO_LARGE;
    case HttpStatus.TOO_MANY_REQUESTS:
      return ErrorCode.TOO_MANY_REQUESTS;
    case HttpStatus.SERVICE_UNAVAILABLE:
      return ErrorCode.SERVICE_UNAVAILABLE;
    default:
      return status < 500 ? ErrorCode.BAD_REQUEST : ErrorCode.INTERNAL_SERVER_ERROR;
  }
}

function httpError(exception: HttpException): Mapped {
  const status = exception.getStatus();
  const body = exception.getResponse();
  let message: string = exception.message;
  let errors: FieldError[] | undefined;
  let errorCode = statusToCode(status);

  if (typeof body === 'string') {
    message = body;
  } else if (body && typeof body === 'object') {
    const obj = body as { message?: unknown; errors?: unknown; errorCode?: unknown };
    const raw = obj.message ?? exception.message;
    // class-validator sends a list; frontends expect one string.
    message = Array.isArray(raw) ? raw.join(', ') : String(raw);
    if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      errors = obj.errors as FieldError[];
      errorCode = ErrorCode.VALIDATION_ERROR;
    }
    // Services raise domain codes as `new ConflictException({ errorCode: 'SOLD_OUT', message })`.
    if (typeof obj.errorCode === 'string' && KNOWN_CODES.has(obj.errorCode)) {
      errorCode = obj.errorCode as ErrorCode;
    }
  }

  const friendly = DEFAULT_MESSAGES[status];
  if (friendly && NEST_DEFAULT_TEXT.test(message)) message = friendly;
  return { status, errorCode, message, errors };
}

/**
 * Turns every thrown thing into the error half of the response contract:
 * `{ success: false, errorCode, message, errors?, reference?, timestamp, path }`.
 * Unexpected errors are never echoed (they can carry SQL, ids or stack
 * details); the person gets a reference that matches the server log line.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const path = request.url.split('?')[0] ?? request.url;

    let mapped: Mapped | null =
      exception instanceof HttpException
        ? httpError(exception)
        : (lifecycleError(exception) ?? prismaError(exception) ?? bodyParserError(exception));

    // Every server-side failure gets a reference and a log line. A 503 keeps
    // its deliberate message ("the database is unreachable"); any other 5xx or
    // unknown error is replaced, because its text was never written for people.
    let reference: string | undefined;
    if (!mapped || mapped.status >= 500) {
      reference = randomBytes(4).toString('hex').toUpperCase();
      this.logger.error(
        `ref=${reference} ${request.method} ${path}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      if (mapped?.status !== HttpStatus.SERVICE_UNAVAILABLE) {
        mapped = {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: ErrorCode.INTERNAL_SERVER_ERROR,
          message: unexpectedMessage(reference),
        };
      }
    }

    const body: ApiErrorResponse = {
      success: false,
      errorCode: mapped.errorCode,
      message: mapped.message,
      ...(mapped.errors ? { errors: mapped.errors } : {}),
      ...(reference ? { reference } : {}),
      timestamp: new Date().toISOString(),
      path,
    };
    response.status(mapped.status).json(body);
  }
}
