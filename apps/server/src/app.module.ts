import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CheckInModule } from './checkin/checkin.controller';
import { EventsModule } from './events/events.controller';
import { OrganizersModule } from './organizers/organizers.module';
import { PublicModule } from './public/public.controller';
import { VenuesModule } from './venues/venues.controller';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    RedisModule,
    AuditModule,
    AuthModule,
    OrganizersModule,
    VenuesModule,
    EventsModule,
    PublicModule,
    OrdersModule,
    CheckInModule,
    // Timers (hold expiry, ended events). Off in tests, which call the jobs directly.
    ...(process.env.NODE_ENV === 'test' ? [] : [ScheduleModule.forRoot()]),
    HealthModule,
  ],
})
export class AppModule {}
