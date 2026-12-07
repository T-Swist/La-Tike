import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  organizerApplicationSchema,
  organizerProfileSchema,
  OrganizerStatus,
  PlatformRole,
  rejectSchema,
  reviewNoteSchema,
  teamInviteSchema,
  teamUpdateSchema,
  trustSchema,
  type OrganizerApplicationInput,
  type OrganizerProfileInput,
  type TeamInviteInput,
} from '@latike/types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BaseAccess, Modules } from '../common/decorators/modules.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { UserContext } from '../common/interfaces/user-context';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { resolveOrganizerId } from '../common/utils/organizer-scope';
import { OrganizersService } from './organizers.service';
import { TeamService } from './team.service';

const { SUPER_ADMIN, PLATFORM_ADMIN, SUPPORT, ORGANIZER_OWNER, ORGANIZER_STAFF } = PlatformRole;

export const adminListQuery = z.object({
  status: z
    .enum(Object.values(OrganizerStatus) as [OrganizerStatus, ...OrganizerStatus[]])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

@ApiTags('Organizers — applying')
@Controller('organizers/applications')
export class OrganizerApplicationsController {
  constructor(@Inject(OrganizersService) private readonly organizers: OrganizersService) {}

  @Post()
  @ApiOperation({ summary: 'Apply to run events on La-Tike (any signed-in user)' })
  apply(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(organizerApplicationSchema)) body: OrganizerApplicationInput,
  ) {
    return this.organizers.apply(user, body);
  }

  @Get('mine')
  @ApiOperation({ summary: 'My applications and their status' })
  mine(@CurrentUser() user: UserContext) {
    return this.organizers.mine(user);
  }
}

@ApiTags('Organizers — admin')
@Controller('admin/organizers')
@Roles(SUPER_ADMIN, PLATFORM_ADMIN, SUPPORT)
export class AdminOrganizersController {
  constructor(@Inject(OrganizersService) private readonly organizers: OrganizersService) {}

  @Get()
  @ApiOperation({ summary: 'Organizers, filtered by status (PENDING = the review queue)' })
  list(@Query(new ZodValidationPipe(adminListQuery)) query: z.infer<typeof adminListQuery>) {
    return this.organizers.list(query.status, query.page, query.limit);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.organizers.get(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Roles(PLATFORM_ADMIN)
  @ApiOperation({
    summary: 'Approve (or reinstate); returns an activation link if the owner has no password yet',
  })
  approve(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewNoteSchema)) body: { note: string | null },
  ) {
    return this.organizers.approve(user, id, body.note);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles(PLATFORM_ADMIN)
  reject(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rejectSchema)) body: { note: string },
  ) {
    return this.organizers.reject(user, id, body.note);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @Roles(PLATFORM_ADMIN)
  suspend(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rejectSchema)) body: { note: string },
  ) {
    return this.organizers.suspend(user, id, body.note);
  }

  @Post(':id/trust')
  @HttpCode(200)
  @Roles(PLATFORM_ADMIN)
  @ApiOperation({ summary: "Trusted organizers' events publish without review" })
  trust(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(trustSchema)) body: { trusted: boolean },
  ) {
    return this.organizers.setTrusted(user, id, body.trusted);
  }
}

@ApiTags('Organizer — profile')
@Controller('organizer/profile')
@Roles(ORGANIZER_OWNER, ORGANIZER_STAFF)
export class OrganizerProfileController {
  constructor(@Inject(OrganizersService) private readonly organizers: OrganizersService) {}

  @Get()
  @BaseAccess()
  get(@CurrentUser() user: UserContext) {
    return this.organizers.profile(resolveOrganizerId(user));
  }

  @Patch()
  @Roles(ORGANIZER_OWNER)
  update(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(organizerProfileSchema)) body: OrganizerProfileInput,
  ) {
    return this.organizers.updateProfile(resolveOrganizerId(user), body);
  }
}

@ApiTags('Organizer — team')
@Controller('organizer/team')
@Roles(ORGANIZER_OWNER, ORGANIZER_STAFF)
@Modules('TEAM')
export class OrganizerTeamController {
  constructor(@Inject(TeamService) private readonly team: TeamService) {}

  @Get()
  list(@CurrentUser() user: UserContext) {
    return this.team.list(resolveOrganizerId(user));
  }

  @Post()
  @ApiOperation({
    summary: 'Invite a team member; returns an activation link if they have no password yet',
  })
  invite(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(teamInviteSchema)) body: TeamInviteInput,
  ) {
    return this.team.invite(user, resolveOrganizerId(user), body);
  }

  @Patch(':membershipId')
  async update(
    @CurrentUser() user: UserContext,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(teamUpdateSchema)) body: z.infer<typeof teamUpdateSchema>,
  ) {
    await this.team.update(user, resolveOrganizerId(user), membershipId, body);
    return { updated: true };
  }

  @Delete(':membershipId')
  async deactivate(@CurrentUser() user: UserContext, @Param('membershipId') membershipId: string) {
    await this.team.deactivate(user, resolveOrganizerId(user), membershipId);
    return { removed: true };
  }
}
