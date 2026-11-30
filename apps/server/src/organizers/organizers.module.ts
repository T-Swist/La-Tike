import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AdminOrganizersController,
  OrganizerApplicationsController,
  OrganizerProfileController,
  OrganizerTeamController,
} from './organizers.controller';
import { OrganizersService } from './organizers.service';
import { TeamService } from './team.service';

@Module({
  imports: [AuthModule],
  controllers: [
    OrganizerApplicationsController,
    AdminOrganizersController,
    OrganizerProfileController,
    OrganizerTeamController,
  ],
  providers: [OrganizersService, TeamService],
})
export class OrganizersModule {}
