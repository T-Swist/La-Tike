import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard } from './guards/csrf.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ModulesGuard } from './guards/modules.guard';
import { RolesGuard } from './guards/roles.guard';
import { ActivationService } from './services/activation.service';
import { OtpService } from './services/otp.service';
import { RateLimitService } from './services/rate-limit.service';
import { SessionService } from './services/session.service';
import { TokenService } from './services/token.service';
import { ConsoleSmsService, SMS_SERVICE } from './sms/sms.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    SessionService,
    RateLimitService,
    OtpService,
    ActivationService,
    // SMS_PROVIDER has one value today ("console"); a real provider is chosen here when it exists.
    { provide: SMS_SERVICE, useClass: ConsoleSmsService },
    // Global guards run in this order (brief §3.5).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ModulesGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
  exports: [RateLimitService, ActivationService, SMS_SERVICE],
})
export class AuthModule {}
