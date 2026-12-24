import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { CoordinatorEventDto, EventCoordinatorDto, RecordedRsvpDto, SetEventCoordinatorDto } from '../dto/event-coordinator.dto';
import { ApiReceptionResult } from '../dto/reception.dto';
import { SubmitRsvpDto } from '../dto/submit-rsvp.dto';
import { EventCoordinatorsService } from '../services/event-coordinators.service';
import { RsvpService } from '../services/rsvp.service';

@ApiTags('Event Coordinators')
@ApiBearerAuth('JWT-auth')
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@UseGuards(JwtAuthGuard)
@Controller()
export class EventCoordinatorsController {
  constructor(private readonly coordinators: EventCoordinatorsService, private readonly rsvp: RsvpService) {}

  @Get('coordinator/events')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List my coordinator assignments', description: 'Returns event details needed to open the guest or RSVP workspace, plus the signed-in coordinator’s assigned permissions.' })
  @ApiReceptionResult(200, CoordinatorEventDto, true)
  myEvents(@CurrentUser() user: JwtPayload) {
    return this.coordinators.myEvents(user.sub);
  }

  @Get('events/:eventId/coordinators')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({ summary: 'List event coordinators', description: 'Event owner only. Returns each account and its delegated permissions for this event.' })
  @ApiReceptionResult(200, EventCoordinatorDto, true)
  @ApiResponse({ status: 403, description: 'Event owner only.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  list(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.coordinators.list(eventId, user.sub);
  }

  @Put('events/:eventId/coordinators')
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({
    summary: 'Add a coordinator or replace their permissions',
    description: 'Event owner only. Enter the phone number of an account that has already signed in. The supplied permissions replace the previous set on this event and are checked on subsequent requests.',
  })
  @ApiReceptionResult(200, EventCoordinatorDto)
  @ApiResponse({ status: 400, description: 'Invalid phone, permission list, or attempt to assign the owner.' })
  @ApiResponse({ status: 403, description: 'Event owner only.' })
  @ApiResponse({ status: 404, description: 'Event or registered account not found.' })
  grant(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: SetEventCoordinatorDto) {
    return this.coordinators.grant(eventId, user.sub, dto.phoneNumber, dto.permissions);
  }

  @Delete('events/:eventId/coordinators/:userId')
  @HttpCode(204)
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOperation({ summary: 'Revoke a coordinator’s access', description: 'Event owner only. Use the userId from the coordinator list. The coordinator loses access immediately on subsequent requests.' })
  @ApiResponse({ status: 204, description: 'Coordinator membership removed or already absent.' })
  @ApiResponse({ status: 403, description: 'Event owner only.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  revoke(
    @Param('eventId', ParseUUIDPipe) eventId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: JwtPayload,
  ) {
    return this.coordinators.revoke(eventId, user.sub, userId);
  }

  @Patch('events/:eventId/guests/:guestId/rsvp')
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'guestId', format: 'uuid' })
  @ApiOperation({
    summary: 'Record an RSVP received on behalf of a guest',
    description: 'Host, administrator or coordinator with RSVP_WRITE. Records acceptance or decline and validates required answers, companion counts and table capacity. The event must be open for RSVP. This action records the actor in the audit log.',
  })
  @ApiReceptionResult(200, RecordedRsvpDto)
  @ApiResponse({ status: 400, description: 'Invalid response or the event is unpublished or expired.' })
  @ApiResponse({ status: 403, description: 'RSVP_WRITE permission required (COORDINATOR_PERMISSION_REQUIRED).' })
  @ApiResponse({ status: 404, description: 'Event or guest not found.' })
  @ApiResponse({ status: 409, description: 'Event cancelled, RSVP cutoff passed, a checked-in guest cannot be declined, or a concurrent change conflicted.' })
  recordRsvp(
    @Param('eventId', ParseUUIDPipe) eventId: string, @Param('guestId', ParseUUIDPipe) guestId: string,
    @CurrentUser() user: JwtPayload, @Body() dto: SubmitRsvpDto,
  ) {
    return this.rsvp.recordRsvp(eventId, guestId, user.sub, user.role, dto);
  }
}
