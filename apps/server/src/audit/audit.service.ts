import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  /** Null for system jobs. */
  userId: string | null;
  /** Email or phone at the time of the action. Stored in the audit table, never written to logs. */
  actorLabel?: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string;
  changes?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Records an action. Never throws: a failed audit write must not undo or
   * fail the business action it describes. Failures are logged by id.
   */
  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: entry.userId,
          actorLabel: entry.actorLabel ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          changes: entry.changes,
          metadata: entry.metadata,
        },
      });
    } catch (error) {
      this.logger.error(
        `Audit write failed: action=${entry.action} entity=${entry.entityType}:${entry.entityId ?? '-'} user=${entry.userId ?? 'system'}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
