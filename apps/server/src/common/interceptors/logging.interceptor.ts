import {
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * One line per request: method, path and time. The query string is dropped
 * because it can hold emails, phone numbers or codes. Failures are logged by
 * the exception filter, with their reference.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const path = request.url.split('?')[0];
    const started = Date.now();
    return next.handle().pipe(
      tap({
        next: () => this.logger.log(`${request.method} ${path} ${Date.now() - started}ms`),
        error: () => this.logger.warn(`${request.method} ${path} failed ${Date.now() - started}ms`),
      }),
    );
  }
}
