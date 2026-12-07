import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  PlatformRole,
  registerDeviceSchema,
  scanSchema,
  syncSchema,
  undoCheckInSchema,
  type RegisterDeviceInput,
  type ScanInput,
  type SyncInput,
} from '@latike/types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Modules } from '../common/decorators/modules.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { UserContext } from '../common/interfaces/user-context';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { resolveOrganizerId } from '../common/utils/organizer-scope';
import { OrdersModule } from '../orders/orders.module';
import { CheckInService } from './checkin.service';

const { ORGANIZER_OWNER, ORGANIZER_STAFF } = PlatformRole;

const searchQuery = z.object({ q: z.string().max(80).default('') });
const rosterQuery = z.object({ deviceId: z.string().min(1).max(64) });

@ApiTags('Organizer — check-in')
@Controller('organizer/check-in')
@Roles(ORGANIZER_OWNER, ORGANIZER_STAFF)
@Modules('CHECK_IN')
export class CheckInController {
  constructor(@Inject(CheckInService) private readonly checkIn: CheckInService) {}

  @Get('sessions')
  @ApiOperation({ summary: 'Dates to check in for: from the last 12 hours on' })
  sessions(@CurrentUser() user: UserContext) {
    return this.checkIn.sessions(resolveOrganizerId(user));
  }

  @Get('sessions/:id/stats')
  stats(@CurrentUser() user: UserContext, @Param('id') id: string) {
    return this.checkIn.stats(resolveOrganizerId(user), id);
  }

  @Get('sessions/:id/search')
  search(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(searchQuery)) query: z.infer<typeof searchQuery>,
  ) {
    return this.checkIn.search(resolveOrganizerId(user), id, query.q);
  }

  @Post('scan')
  @HttpCode(200)
  @ApiOperation({ summary: 'Scan a QR code, a typed code, or a ticket picked from search' })
  scan(@CurrentUser() user: UserContext, @Body(new ZodValidationPipe(scanSchema)) body: ScanInput) {
    return this.checkIn.scan(user, resolveOrganizerId(user), body);
  }

  @Post('tickets/:id/undo')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reverse a mistaken check-in (audited)' })
  undo(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(undoCheckInSchema)) body: { reason: string },
  ) {
    return this.checkIn.undo(user, resolveOrganizerId(user), id, body.reason);
  }

  @Get('sessions/:id/roster')
  @ApiOperation({ summary: 'Tickets for an offline device (QR tokens only as hashes)' })
  roster(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(rosterQuery)) query: z.infer<typeof rosterQuery>,
  ) {
    return this.checkIn.roster(resolveOrganizerId(user), id, query.deviceId);
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Apply scans made offline; re-sending is safe' })
  sync(@CurrentUser() user: UserContext, @Body(new ZodValidationPipe(syncSchema)) body: SyncInput) {
    return this.checkIn.sync(user, resolveOrganizerId(user), body);
  }
}

@ApiTags('Organizer — scanner devices')
@Controller('organizer/scanner-devices')
@Roles(ORGANIZER_OWNER, ORGANIZER_STAFF)
export class ScannerDevicesController {
  constructor(@Inject(CheckInService) private readonly checkIn: CheckInService) {}

  @Get()
  @Modules('CHECK_IN')
  list(@CurrentUser() user: UserContext) {
    return this.checkIn.devices(resolveOrganizerId(user));
  }

  @Post()
  @Modules('CHECK_IN')
  @ApiOperation({
    summary: 'Register this device for offline scanning (same installation → same device)',
  })
  register(
    @CurrentUser() user: UserContext,
    @Body(new ZodValidationPipe(registerDeviceSchema)) body: RegisterDeviceInput,
  ) {
    return this.checkIn.registerDevice(user, resolveOrganizerId(user), body);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @Modules('TEAM')
  async revoke(@CurrentUser() user: UserContext, @Param('id') id: string) {
    await this.checkIn.revokeDevice(user, resolveOrganizerId(user), id);
    return { revoked: true };
  }
}

@Module({
  imports: [OrdersModule],
  controllers: [CheckInController, ScannerDevicesController],
  providers: [CheckInService],
})
export class CheckInModule {}
