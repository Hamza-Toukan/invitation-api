import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { GuestsService } from '../services/guests.service';
import { AssignGuestTableDto, CreateEventTableDto, EventTableDto } from '../dto';
import { ApiReceptionResult } from '../dto/reception.dto';

@ApiTags('Event Tables')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/tables')
export class EventTablesController {
  constructor(private readonly guestsService: GuestsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a table', description: 'Creates a named table for an event. Only its host or an administrator can call this endpoint. Name must be unique within the event; capacity counts the guest and confirmed companions.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Table created in the standard API response envelope.', type: EventTableDto })
  @ApiResponse({ status: 400, description: 'Duplicate name or invalid capacity.' })
  @ApiResponse({ status: 403, description: 'Event management access or a plan with TABLE_SEATING is required. Drafts may prepare tables. Missing feature: PLAN_FEATURE_REQUIRED.' })
  async create(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: CreateEventTableDto) {
    return this.guestsService.createTable(eventId, user.sub, dto, user.role);
  }

  @Get()
  @ApiOperation({ summary: 'List event tables and seat usage', description: 'Returns table names, capacity, and seat totals. Available to the event reception team, host and administrators. Table creation and seating changes require event management access.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiReceptionResult(200, EventTableDto, true)
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Event reception access or a plan with TABLE_SEATING is required. Missing feature: PLAN_FEATURE_REQUIRED.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  async list(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.guestsService.getTables(eventId, user.sub, user.role);
  }

  @Patch('guests/:guestId')
  @ApiOperation({ summary: 'Assign or unassign a guest table', description: 'Send tableId as a UUID for a table in this event, or null to remove the assignment. A guest uses one seat plus confirmed companions. Returns the updated guest. Host or administrator only.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'guestId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Updated guest in the standard API response envelope.' })
  @ApiResponse({ status: 400, description: 'Table capacity exceeded or assignment conflict.' })
  @ApiResponse({ status: 403, description: 'Event management access is required. New assignments on paid events require TABLE_SEATING (PLAN_FEATURE_REQUIRED).' })
  @ApiResponse({ status: 404, description: 'Guest or table not found in this event.' })
  async assign(@Param('eventId', ParseUUIDPipe) eventId: string, @Param('guestId', ParseUUIDPipe) guestId: string, @CurrentUser() user: JwtPayload, @Body() dto: AssignGuestTableDto) {
    return this.guestsService.assignGuestTable(eventId, guestId, dto.tableId, user.sub, user.role);
  }

  @Delete(':tableId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an event table', description: 'Event host or administrator only. Removes the table and clears its guest assignments. Use this to clear draft tables before selecting a plan without seating.' })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'tableId', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Table removed.' })
  @ApiResponse({ status: 403, description: 'Event management access is required.' })
  @ApiResponse({ status: 404, description: 'Event or table not found.' })
  async remove(@Param('eventId', ParseUUIDPipe) eventId: string, @Param('tableId', ParseUUIDPipe) tableId: string, @CurrentUser() user: JwtPayload) {
    await this.guestsService.deleteTable(eventId, tableId, user.sub, user.role);
  }
}
