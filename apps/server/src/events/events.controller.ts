import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  cancelEventSchema,
  eventCreateSchema,
  EventStatus,
  eventUpdateSchema,
  PlatformRole,
  rejectSchema,
  reviewNoteSchema,
  sessionsBulkSchema,
  sessionUpdateSchema,
  ticketTypesBulkSchema,
  ticketTypeUpdateSchema,
  type EventCreateInput,
  type EventUpdateInput,
  type SessionsBulkInput,
  type TicketTypesBulkInput,
} from '@latike/types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BaseAccess, Modules } from '../common/decorators/modules.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { UserContext } from '../common/interfaces/user-context';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { resolveOrganizerId } from '../common/utils/organizer-scope';
import { EventsService } from './events.service';

const { SUPER_ADMIN, PLATFORM_ADMIN, SUPPORT, ORGANIZER_OWNER, ORGANIZER_STAFF } = PlatformRole;

const adminQuery = z.object({
  status: z
    .enum(Object.values(EventStatus) as [EventStatus, ...EventStatus[]])
    .default('PENDING_REVIEW'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

@ApiTags('Organizer — events')
@Controller('organizer/events')
@Roles(ORGANIZER_OWNER, ORGANIZER_STAFF)
export class OrganizerEventsController {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  @Get()
  @BaseAccess()
  list(@CurrentUser() user: UserContext) {
    return this.events.list(resolveOrganizerId(user));
  }

  @Post()
  @Modules('EVENTS')
  @ApiOperation({ summary: 'Create a draft event' })
  create(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(eventCreateSchema)) body: EventCreateInput,
  ) {
    return this.events.create(user, resolveOrganizerId(user), body);
  }

  @Get(':id')
  @BaseAccess()
  get(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.events.get(resolveOrganizerId(user), id);
  }

  @Patch(':id')
  @Modules('EVENTS')
  update(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(eventUpdateSchema)) body: EventUpdateInput,
  ) {
    return this.events.update(resolveOrganizerId(user), id, body);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @Modules('EVENTS')
  @ApiOperation({ summary: 'Send for review (or publish, for trusted organizers)' })
  submit(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.events.submit(user, resolveOrganizerId(user), id);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  @Modules('EVENTS')
  withdraw(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.events.withdraw(resolveOrganizerId(user), id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles(ORGANIZER_OWNER)
  cancel(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelEventSchema)) body: { reason: string },
  ) {
    return this.events.cancel(user, resolveOrganizerId(user), id, body.reason);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @Roles(ORGANIZER_OWNER)
  archive(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.events.archive(user, resolveOrganizerId(user), id);
  }

  @Post(':id/sessions')
  @Modules('EVENTS')
  @ApiOperation({ summary: 'Add one or more dates' })
  addSessions(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sessionsBulkSchema)) body: SessionsBulkInput,
  ) {
    return this.events.addSessions(resolveOrganizerId(user), id, body.sessions);
  }

  @Patch(':id/sessions/:sessionId')
  @Modules('EVENTS')
  updateSession(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(sessionUpdateSchema)) body: z.infer<typeof sessionUpdateSchema>,
  ) {
    return this.events.updateSession(resolveOrganizerId(user), id, sessionId, body);
  }

  @Delete(':id/sessions/:sessionId')
  @Modules('EVENTS')
  removeSession(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
  ) {
    return this.events.removeSession(resolveOrganizerId(user), id, sessionId);
  }

  @Post(':id/ticket-types')
  @Modules('TICKETING')
  @ApiOperation({ summary: 'Add one or more ticket types' })
  addTicketTypes(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ticketTypesBulkSchema)) body: TicketTypesBulkInput,
  ) {
    return this.events.addTicketTypes(resolveOrganizerId(user), id, body.ticketTypes);
  }

  @Patch(':id/ticket-types/:ticketTypeId')
  @Modules('TICKETING')
  updateTicketType(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Param('ticketTypeId') ticketTypeId: string,
    @Body(new ZodValidationPipe(ticketTypeUpdateSchema))
    body: z.infer<typeof ticketTypeUpdateSchema>,
  ) {
    return this.events.updateTicketType(resolveOrganizerId(user), id, ticketTypeId, body);
  }

  @Delete(':id/ticket-types/:ticketTypeId')
  @Modules('TICKETING')
  removeTicketType(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Param('ticketTypeId') ticketTypeId: string,
  ) {
    return this.events.removeTicketType(resolveOrganizerId(user), id, ticketTypeId);
  }
}

@ApiTags('Events — admin review')
@Controller('admin/events')
@Roles(SUPER_ADMIN, PLATFORM_ADMIN, SUPPORT)
export class AdminEventsController {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Events by status (default: the review queue, oldest first)' })
  list(@Query(new ZodValidationPipe(adminQuery)) query: z.infer<typeof adminQuery>) {
    return this.events.adminList(query.status, query.page, query.limit);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.events.adminGet(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Roles(PLATFORM_ADMIN)
  approve(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewNoteSchema)) body: { note: string | null },
  ) {
    return this.events.approve(user, id, body.note);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles(PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Send back to draft with a reason the organizer will see' })
  reject(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rejectSchema)) body: { note: string },
  ) {
    return this.events.reject(user, id, body.note);
  }
}

@Module({
  controllers: [OrganizerEventsController, AdminEventsController],
  providers: [EventsService],
})
export class EventsModule {}
