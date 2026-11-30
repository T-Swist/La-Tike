import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthedRequest, UserContext } from '../interfaces/user-context';

/** The signed-in caller, as loaded by JwtAuthGuard on this request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UserContext =>
    ctx.switchToHttp().getRequest<AuthedRequest>().user,
);
