import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SMS_SERVICE, type SmsService } from '../auth/sms/sms.service';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

type Notice = 'confirmed' | 'approved' | 'rejected';

/**
 * Tells buyers by SMS (brief override 6) when a booking is confirmed,
 * approved (pay now) or declined. Only buyers with a phone number; email
 * comes with the email step. Never throws: a failed message must not undo the
 * booking. Logs ids only.
 */
@Injectable()
export class OrderNotifier {
  private readonly logger = new Logger(OrderNotifier.name);
  private readonly webUrl: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SMS_SERVICE) private readonly sms: SmsService,
    @Inject(ConfigService) config: ConfigService<Env, true>,
  ) {
    this.webUrl = config.get('WEB_URL', { infer: true });
  }

  async send(orderId: string, notice: Notice): Promise<void> {
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { user: { select: { phone: true } }, event: { select: { title: true } } },
      });
      if (!order?.user.phone) return;
      const link = `${this.webUrl}/account/orders/${order.id}`;
      const text = {
        confirmed: `La-Tike: booking ${order.code} for ${order.event.title} is confirmed. Your tickets: ${link}`,
        approved: `La-Tike: the organizer accepted booking ${order.code} for ${order.event.title}. Pay within 24 hours to keep it: ${link}`,
        rejected: `La-Tike: the organizer couldn't accept booking ${order.code} for ${order.event.title}. Details: ${link}`,
      }[notice];
      await this.sms.send(order.user.phone, text);
    } catch (error) {
      this.logger.error(
        `SMS for order ${orderId} (${notice}) failed`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
