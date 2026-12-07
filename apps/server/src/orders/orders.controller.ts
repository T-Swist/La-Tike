import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import {
  checkoutSchema,
  OrderStatus,
  payOrderSchema,
  PlatformRole,
  recordPaymentSchema,
  type CheckoutInput,
  type PayOrderInput,
  type RecordPaymentInput,
} from '@latike/types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Modules } from '../common/decorators/modules.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { UserContext } from '../common/interfaces/user-context';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { resolveOrganizerId } from '../common/utils/organizer-scope';
import { CheckoutService } from './checkout.service';
import { OrdersService } from './orders.service';

const { ORGANIZER_OWNER, ORGANIZER_STAFF } = PlatformRole;

const organizerQuery = z.object({
  eventId: z.string().max(64).optional(),
  status: z.enum(Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]]).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

@ApiTags('Booking')
@Controller()
export class BookingController {
  constructor(
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
    @Inject(OrdersService) private readonly orders: OrdersService,
  ) {}

  @Post('checkout')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Retrying with the same key returns the same order',
  })
  @ApiOperation({ summary: 'Book tickets for one date' })
  book(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(checkoutSchema)) body: CheckoutInput,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.checkout.checkout(user, body, idempotencyKey);
  }

  @Post('orders/:id/pay')
  @HttpCode(200)
  pay(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(payOrderSchema)) body: PayOrderInput,
  ) {
    return this.checkout.pay(user, id, body.provider);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.checkout.cancel(user, id);
  }

  @Get('me/orders')
  mine(@CurrentUser() user: UserContext) {
    return this.orders.mine(user.userId);
  }

  @Get('me/orders/:id')
  myOrder(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.orders.myOrder(user.userId, id);
  }
}

@ApiTags('Organizer — orders')
@Controller('organizer/orders')
@Roles(ORGANIZER_OWNER, ORGANIZER_STAFF)
export class OrganizerOrdersController {
  constructor(
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
    @Inject(OrdersService) private readonly orders: OrdersService,
  ) {}

  // Door staff look orders up too (to take cash), so CHECK_IN is enough to read.
  @Get()
  @Modules('ORDERS', 'CHECK_IN')
  list(
    @CurrentUser() user: UserContext,
    @Query(new ZodValidationPipe(organizerQuery)) query: z.infer<typeof organizerQuery>,
  ) {
    return this.orders.organizerOrders(resolveOrganizerId(user), query);
  }

  @Get(':id')
  @Modules('ORDERS', 'CHECK_IN')
  get(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.orders.organizerOrder(resolveOrganizerId(user), id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Modules('ORDERS')
  approve(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.checkout.approve(user, resolveOrganizerId(user), id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Modules('ORDERS')
  reject(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.checkout.reject(user, resolveOrganizerId(user), id);
  }

  @Post(':id/record-payment')
  @HttpCode(200)
  @Modules('ORDERS', 'CHECK_IN')
  @ApiOperation({ summary: 'Record cash taken at the door or box office, with the receipt number' })
  recordPayment(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(recordPaymentSchema)) body: RecordPaymentInput,
  ) {
    return this.checkout.recordCash(user, resolveOrganizerId(user), id, body);
  }
}

@ApiTags('Payments')
@Public()
@Controller('payments/webhooks')
export class PaymentWebhooksController {
  constructor(@Inject(CheckoutService) private readonly checkout: CheckoutService) {}

  @Post(':provider')
  @HttpCode(200)
  @ApiOperation({ summary: 'Payment provider callbacks (signature checked on the raw body)' })
  receive(@Param('provider') provider: string, @Req() req: Request & { rawBody?: Buffer }) {
    return this.checkout.webhook(provider, req.rawBody, req.headers);
  }
}
