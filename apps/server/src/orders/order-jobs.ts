import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Housekeeping on a timer. Correctness never waits for these: availability
 * already ignores lapsed holds and public listings already hide past dates.
 * They keep statuses honest for people reading them.
 */
@Injectable()
export class OrderJobs {
  private readonly logger = new Logger(OrderJobs.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Pending payments whose hold ran out become EXPIRED. */
  @Cron(CronExpression.EVERY_MINUTE)
  async expireHolds(now = new Date()): Promise<number> {
    const { count } = await this.prisma.order.updateMany({
      where: { status: 'PENDING_PAYMENT', holdExpiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    if (count > 0) this.logger.log(`Expired ${count} unpaid booking(s)`);
    return count;
  }

  /** Published events whose last date is over become ENDED (the lifecycle trigger allows it). */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async endFinishedEvents(now = new Date()): Promise<number> {
    const count = await this.prisma.$executeRaw`
      UPDATE "events" e SET "status" = 'ENDED', "updatedAt" = ${now}
      WHERE e."status" IN ('PUBLISHED', 'SALES_CLOSED')
        AND EXISTS (SELECT 1 FROM "event_sessions" s WHERE s."eventId" = e."id")
        AND NOT EXISTS (SELECT 1 FROM "event_sessions" s WHERE s."eventId" = e."id" AND s."endsAt" > ${now})`;
    if (count > 0) this.logger.log(`Marked ${count} event(s) as ended`);
    return count;
  }
}
