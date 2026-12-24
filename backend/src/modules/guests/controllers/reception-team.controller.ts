import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { AddReceptionMemberDto, ApiReceptionResult, ReceptionEventDto, ReceptionLogEntryDto, ReceptionLogQueryDto, ReceptionMemberDto } from '../dto/reception.dto';
import { GuestsService } from '../services/guests.service';

@ApiTags('Reception Team')
@ApiBearerAuth('JWT-auth')
@ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
@UseGuards(JwtAuthGuard)
@Controller()
export class ReceptionTeamController {
  constructor(private readonly guests: GuestsService) {}

  @Get('reception/events')
  @ApiOperation({ summary: 'List my reception assignments', description: 'Returns event IDs, titles and dates for events where the signed-in user is on the reception team.' })
  @ApiReceptionResult(200, ReceptionEventDto, true)
  myEvents(@CurrentUser() user: JwtPayload) {
    return this.guests.listReceptionEvents(user.sub);
  }

  @Get('events/:eventId/reception/team')
  @ApiOperation({ summary: 'List the reception team', description: 'Event host or administrator only. Requires RECEPTION (403 PLAN_FEATURE_REQUIRED).' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiReceptionResult(200, ReceptionMemberDto, true)
  @ApiResponse({ status: 403, description: 'Event management access is required.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  team(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.guests.listReceptionTeam(eventId, user.sub, user.role);
  }

  @Put('events/:eventId/reception/team')
  @ApiOperation({ summary: 'Grant reception access by phone number', description: 'Requires RECEPTION (403 PLAN_FEATURE_REQUIRED). The member must already have an account. Repeating the request preserves the existing assignment. Event host or administrator only.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiReceptionResult(200, ReceptionMemberDto)
  @ApiResponse({ status: 400, description: 'Invalid phone number or event ID.' })
  @ApiResponse({ status: 403, description: 'Event management access is required.' })
  @ApiResponse({ status: 404, description: 'Event or user account not found.' })
  add(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: AddReceptionMemberDto) {
    return this.guests.addReceptionMember(eventId, user.sub, dto.phoneNumber, user.role);
  }

  @Delete('events/:eventId/reception/team/:memberId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke reception access', description: 'Use the member userId from the team list. Revocation takes effect on subsequent requests. Event host or administrator only.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'memberId', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Reception assignment removed or already absent.' })
  @ApiResponse({ status: 403, description: 'Event management access is required.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  revoke(@Param('eventId', ParseUUIDPipe) eventId: string, @Param('memberId', ParseUUIDPipe) memberId: string, @CurrentUser() user: JwtPayload) {
    return this.guests.removeReceptionMember(eventId, user.sub, memberId, user.role);
  }

  @Get('events/:eventId/reception/check-ins')
  @ApiOperation({ summary: 'Read the first check-in audit log', description: 'Event host or administrator only. Requires RECEPTION (403 PLAN_FEATURE_REQUIRED). Entries are sorted newest first. Check-ins recorded before this feature are absent from the audit log.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiReceptionResult(200, ReceptionLogEntryDto, true)
  @ApiResponse({ status: 400, description: 'Invalid pagination or event ID.' })
  @ApiResponse({ status: 403, description: 'Event management access is required.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  logs(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Query() query: ReceptionLogQueryDto) {
    return this.guests.listCheckInLog(eventId, user.sub, query.page, query.limit, user.role);
  }
}
