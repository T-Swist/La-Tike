import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { PlatformRole, venueSchema, venueUpdateSchema, type VenueInput } from '@latike/types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BaseAccess, Modules } from '../common/decorators/modules.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { UserContext } from '../common/interfaces/user-context';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { resolveOrganizerId } from '../common/utils/organizer-scope';
import { PrismaService } from '../prisma/prisma.service';

/** An organizer's venues. Every query is filtered by the session's organizer. */
@Injectable()
export class VenuesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(organizerId: string) {
    return this.prisma.venue.findMany({ where: { organizerId }, orderBy: { name: 'asc' } });
  }

  create(organizerId: string, input: VenueInput) {
    return this.prisma.venue.create({ data: { ...input, organizerId } });
  }

  async update(organizerId: string, id: string, input: Partial<VenueInput>) {
    await this.find(organizerId, id);
    return this.prisma.venue.update({ where: { id }, data: input });
  }

  async remove(organizerId: string, id: string) {
    await this.find(organizerId, id);
    const used = await this.prisma.event.count({ where: { venueId: id } });
    if (used > 0) {
      throw new ConflictException(
        'This venue is used by an event. Change the event’s venue first.',
      );
    }
    await this.prisma.venue.delete({ where: { id } });
  }

  private async find(organizerId: string, id: string) {
    const venue = await this.prisma.venue.findFirst({ where: { id, organizerId } });
    if (!venue) throw new NotFoundException('This venue no longer exists.');
    return venue;
  }
}

@ApiTags('Organizer — venues')
@Controller('organizer/venues')
@Roles(PlatformRole.ORGANIZER_OWNER, PlatformRole.ORGANIZER_STAFF)
export class VenuesController {
  constructor(@Inject(VenuesService) private readonly venues: VenuesService) {}

  @Get()
  @BaseAccess()
  list(@CurrentUser() user: UserContext) {
    return this.venues.list(resolveOrganizerId(user));
  }

  @Post()
  @Modules('EVENTS')
  create(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(venueSchema)) body: VenueInput,
  ) {
    return this.venues.create(resolveOrganizerId(user), body);
  }

  @Patch(':id')
  @Modules('EVENTS')
  update(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(venueUpdateSchema)) body: z.infer<typeof venueUpdateSchema>,
  ) {
    return this.venues.update(resolveOrganizerId(user), id, body);
  }

  @Delete(':id')
  @Modules('EVENTS')
  async remove(@CurrentUser() user: UserContext, @Param('id') id: string) {
    await this.venues.remove(resolveOrganizerId(user), id);
    return { removed: true };
  }
}

@Module({ controllers: [VenuesController], providers: [VenuesService] })
export class VenuesModule {}
