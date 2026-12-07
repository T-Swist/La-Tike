import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import type { Env } from '../config/env';
import { MockPaymentProvider } from '../payments/mock.provider';
import { PAYMENT_PROVIDERS, type PaymentProvider } from '../payments/payment-provider';
import { CheckoutService } from './checkout.service';
import { OrderJobs } from './order-jobs';
import { OrderNotifier } from './order-notifier';
import {
  BookingController,
  OrganizerOrdersController,
  PaymentWebhooksController,
} from './orders.controller';
import { OrdersService } from './orders.service';
import { TicketTokens } from './ticket-tokens';

@Module({
  imports: [AuthModule],
  controllers: [BookingController, OrganizerOrdersController, PaymentWebhooksController],
  providers: [
    CheckoutService,
    OrdersService,
    OrderNotifier,
    OrderJobs,
    TicketTokens,
    MockPaymentProvider,
    {
      // Only the providers named in PAYMENT_PROVIDERS can be used (D3, D12).
      provide: PAYMENT_PROVIDERS,
      inject: [ConfigService, MockPaymentProvider],
      useFactory: (
        config: ConfigService<Env, true>,
        mock: MockPaymentProvider,
      ): PaymentProvider[] => {
        const enabled = new Set(config.get('PAYMENT_PROVIDERS', { infer: true }));
        return [mock].filter((p) => enabled.has(p.id as never));
      },
    },
  ],
  exports: [TicketTokens],
})
export class OrdersModule {}
