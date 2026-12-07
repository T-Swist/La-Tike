import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Ip,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  activateSchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  refreshBodySchema,
  registerSchema,
  switchOrganizerSchema,
  type ActivateInput,
  type AppContext,
  type LoginInput,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RegisterInput,
} from '@latike/types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { UserContext } from '../common/interfaces/user-context';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthService, toAuthUser } from './auth.service';
import { ActivationService } from './services/activation.service';
import { cookieNames, parseAppContext } from './sign-in-rules';

function requireContext(header: unknown): AppContext {
  const ctx = parseAppContext(header);
  if (!ctx) {
    throw new BadRequestException(
      "This request didn't say which La-Tike app sent it. Update the app and try again.",
    );
  }
  return ctx;
}

@ApiTags('Auth')
@ApiHeader({ name: 'x-app-context', enum: ['web', 'portal', 'mobile', 'scanner'], required: true })
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ActivationService) private readonly activation: ActivationService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Headers('x-app-context') ctx: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(body, requireContext(ctx), ip, res);
  }

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Create an attendee account with email and password, and sign in' })
  register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Headers('x-app-context') ctx: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.register(body, requireContext(ctx), ip, res);
  }

  @Public()
  @Post('otp/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a 6-digit sign-in code by SMS' })
  requestOtp(
    @Body(new ZodValidationPipe(otpRequestSchema)) body: OtpRequestInput,
    @Headers('x-app-context') ctx: string | undefined,
    @Ip() ip: string,
  ) {
    return this.auth.requestOtp(body.phone, requireContext(ctx), ip);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Sign in with the SMS code; creates the account the first time (name required then)',
  })
  verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) body: OtpVerifyInput,
    @Headers('x-app-context') ctx: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.verifyOtp(body, requireContext(ctx), res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Renew the access token (cookies for web/portal, body for mobile/scanner)',
  })
  refresh(
    @Req() req: Request,
    @Body() body: unknown,
    @Headers('x-app-context') rawCtx: string | undefined,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ctx = requireContext(rawCtx);
    const names = cookieNames(ctx);
    if (names) {
      const cookies = (req.cookies ?? {}) as Record<string, unknown>;
      const sid = cookies[names.sid];
      const token = cookies[names.refresh];
      return this.auth.refresh(
        ctx,
        typeof sid === 'string' ? sid : undefined,
        typeof token === 'string' ? token : undefined,
        ip,
        res,
      );
    }
    const parsed = refreshBodySchema.safeParse(body);
    return this.auth.refresh(ctx, parsed.data?.sessionId, parsed.data?.refreshToken, ip, res);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign out of this session' })
  logout(@CurrentUser() user: UserContext, @Res({ passthrough: true }) res: Response) {
    return this.auth.logout(user, res);
  }

  @Post('logout-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign out of every session on every device' })
  logoutAll(@CurrentUser() user: UserContext, @Res({ passthrough: true }) res: Response) {
    return this.auth.logoutAll(user, res);
  }

  @Post('switch-organizer')
  @HttpCode(200)
  @ApiOperation({ summary: 'Work in another organizer you belong to' })
  switchOrganizer(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(switchOrganizerSchema)) body: { organizerId: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.switchOrganizer(user, body.organizerId, res);
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in user and their memberships' })
  me(@CurrentUser() user: UserContext) {
    return { user: toAuthUser(user) };
  }

  @Public()
  @Post('activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set a password with the one-time link from an invitation' })
  async activate(@Body(new ZodValidationPipe(activateSchema)) body: ActivateInput) {
    await this.activation.activate(body.token, body.password);
    return { activated: true };
  }
}
