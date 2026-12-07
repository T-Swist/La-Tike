import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { AuditService } from './audit.service';

describe('AuditService.log', () => {
  afterEach(() => jest.restoreAllMocks());

  it('writes the entry', async () => {
    const create = jest.fn().mockResolvedValue({});
    const service = new AuditService({ auditLog: { create } } as unknown as PrismaService);
    await service.log({ userId: 'u1', action: 'USER_CREATED', entityType: 'User', entityId: 'u2' });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'u1',
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: 'u2',
      }),
    });
  });

  it('never throws when the write fails, and logs ids only', async () => {
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const create = jest.fn().mockRejectedValue(new Error('db down'));
    const service = new AuditService({ auditLog: { create } } as unknown as PrismaService);

    await expect(
      service.log({
        userId: 'u1',
        actorLabel: '+231770123456',
        action: 'USER_UPDATED',
        entityType: 'User',
      }),
    ).resolves.toBeUndefined();

    const message = logError.mock.calls[0]?.[0] as string;
    expect(message).toContain('user=u1');
    expect(message).not.toContain('+231770123456');
  });
});
