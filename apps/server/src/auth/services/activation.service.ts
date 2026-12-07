import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { hashPassword } from './password';

export const ACTIVATION_TTL_HOURS = 72;

const INVALID_LINK =
  'This activation link is not valid. It may have expired or been used already. Ask whoever invited you to send a new one.';

/**
 * One-time links for invited staff and admins to set their password. The
 * invite endpoints that call `issue` arrive with team management (Phase 3).
 */
@Injectable()
export class ActivationService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Returns the raw token for the invite link. Only its hash is stored. */
  async issue(userId: string, ttlHours = ACTIVATION_TTL_HOURS): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.activationToken.create({
      data: {
        userId,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + ttlHours * 3_600_000),
      },
    });
    return token;
  }

  /** Sets the password and uses up the token. The invite arrived by email, so the email counts as verified. */
  async activate(token: string, password: string): Promise<void> {
    const row = await this.prisma.activationToken.findUnique({ where: { tokenHash: hash(token) } });
    if (!row || row.usedAt || row.expiresAt <= new Date())
      throw new BadRequestException(INVALID_LINK);

    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      // The usedAt condition makes a second, simultaneous use find nothing to update.
      const used = await tx.activationToken.updateMany({
        where: { id: row.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count !== 1) throw new BadRequestException(INVALID_LINK);
      const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
      await tx.user.update({
        where: { id: row.userId },
        data: { passwordHash, emailVerifiedAt: user.emailVerifiedAt ?? new Date() },
      });
    });
    await this.audit.log({
      userId: row.userId,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: row.userId,
      changes: { password: 'set by activation link' },
    });
  }
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
