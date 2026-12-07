import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Database and Redis reachability, for load balancers and uptime checks',
  })
  async check() {
    const [database, redis] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      this.redis.ping(),
    ]);
    if (!database || !redis) {
      const down = [!database && 'database', !redis && 'cache'].filter(Boolean).join(' and ');
      throw new ServiceUnavailableException(
        `The ${down} is not reachable right now. Please try again shortly.`,
      );
    }
    return { status: 'ok', database: 'up', redis: 'up' };
  }
}
