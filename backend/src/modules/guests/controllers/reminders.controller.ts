import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, UseGuards, applyDecorators, type Type } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { GuestsService } from '../services/guests.service';
import { ReminderPreviewGuestDto } from '../dto';
import { QuestionReminderPreviewGuestDto } from '../dto/reminder-preview.dto';
import { RsvpDeadlineDto, RsvpReminderDto, ScheduleRsvpReminderDto, SetRsvpDeadlineDto } from '../dto/rsvp-reminder.dto';
import { RsvpRemindersService } from '../services/rsvp-reminders.service';

function ApiReminderResponse(status: number, model: Type<unknown>, array = false) {
  const item = { $ref: getSchemaPath(model) };
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description: 'Standard API response with the result in data.',
      schema: {
        type: 'object',
        required: ['success', 'statusCode', 'message', 'data', 'timestamp'],
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: status },
          message: { type: 'string', example: 'Operation completed successfully' },
          timestamp: { type: 'string', format: 'date-time' },
          data: array ? { type: 'array', items: item } : item,
        },
      },
    }),
  );
}

@ApiTags('Guest Reminders')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid', description: 'Event ID. Only the event host or an administrator may use these routes.' })
@ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
@ApiResponse({ status: 403, description: 'Event management access is required. Scheduling and previews also require MESSAGING (PLAN_FEATURE_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event or reminder not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/reminders')
export class RemindersController {
  constructor(private readonly guestsService: GuestsService, private readonly reminders: RsvpRemindersService) {}

  @Post('rsvp')
  @ApiOperation({ summary: 'Schedule a reminder to reply to RSVP', description: 'Creates one RSVP reminder for guests who have not replied. The send time must precede the reply deadline when one is set. The worker rechecks eligibility before sending.' })
  @ApiReminderResponse(201, RsvpReminderDto)
  @ApiResponse({ status: 400, description: 'Invalid send time, channel, event status, or RSVP cutoff.' })
  @ApiResponse({ status: 409, description: 'An RSVP reminder already exists. Cancel a scheduled reminder before creating another.' })
  schedule(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: ScheduleRsvpReminderDto) {
    return this.reminders.schedule(eventId, user.sub, user.role, new Date(dto.sendAt), dto.channel);
  }

  @Get('rsvp')
  @ApiOperation({ summary: 'Get the RSVP reminder and send counts' })
  @ApiReminderResponse(200, RsvpReminderDto)
  get(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.reminders.get(eventId, user.sub, user.role);
  }

  @Delete('rsvp')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cancel a scheduled RSVP reminder', description: 'Removes an RSVP reminder before processing starts. A new schedule can then be created.' })
  @ApiResponse({ status: 204, description: 'Schedule cancelled. No response body.' })
  @ApiResponse({ status: 409, description: 'The reminder is already running or has ended.' })
  async cancel(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    await this.reminders.cancel(eventId, user.sub, user.role);
  }

  @Post('pre-event')
  @ApiOperation({ summary: 'Schedule a pre-event reminder for confirmed guests', description: 'One independent schedule per event. Only guests with ACCEPTED RSVP and a valid phone number at send time receive it. The send time must precede the event and expiry.' })
  @ApiReminderResponse(201, RsvpReminderDto)
  @ApiResponse({ status: 400, description: 'Invalid send time, channel, or event status.' })
  @ApiResponse({ status: 409, description: 'A pre-event reminder already exists.' })
  schedulePreEvent(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: ScheduleRsvpReminderDto) {
    return this.reminders.schedule(eventId, user.sub, user.role, new Date(dto.sendAt), dto.channel, 'PRE_EVENT');
  }

  @Get('pre-event')
  @ApiOperation({ summary: 'Get the pre-event reminder and send counts' })
  @ApiReminderResponse(200, RsvpReminderDto)
  getPreEvent(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.reminders.get(eventId, user.sub, user.role, 'PRE_EVENT');
  }

  @Delete('pre-event')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cancel a scheduled pre-event reminder', description: 'Cancellation is available until processing starts.' })
  @ApiResponse({ status: 204, description: 'Schedule cancelled. No response body.' })
  @ApiResponse({ status: 409, description: 'The pre-event reminder is already running or has ended.' })
  async cancelPreEvent(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    await this.reminders.cancel(eventId, user.sub, user.role, 'PRE_EVENT');
  }

  @Post('questions/:questionId')
  @ApiParam({ name: 'questionId', format: 'uuid', description: 'Active RSVP question belonging to this event.' })
  @ApiOperation({
    summary: 'Schedule an RSVP question reminder',
    description: 'One independent schedule per question. Sends only to pending or accepted guests who have a valid phone and no saved answer to that question when the reminder is processed. Must precede the event, its expiry and any RSVP deadline. Each guest receives at most one send attempt for this question.',
  })
  @ApiReminderResponse(201, RsvpReminderDto)
  @ApiResponse({ status: 400, description: 'Invalid send time, channel, event status, reply cutoff or archived question.' })
  @ApiResponse({ status: 409, description: 'A reminder already exists for this question.' })
  scheduleQuestion(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ScheduleRsvpReminderDto,
  ) {
    return this.reminders.schedule(eventId, user.sub, user.role, new Date(dto.sendAt), dto.channel, 'QUESTION', questionId);
  }

  @Get('questions/:questionId')
  @ApiParam({ name: 'questionId', format: 'uuid' })
  @ApiOperation({ summary: 'Get the question reminder and send counts', description: 'Returns the status and per-attempt totals of this question reminder, including archived questions.' })
  @ApiReminderResponse(200, RsvpReminderDto)
  getQuestion(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.reminders.get(eventId, user.sub, user.role, 'QUESTION', questionId);
  }

  @Delete('questions/:questionId')
  @HttpCode(204)
  @ApiParam({ name: 'questionId', format: 'uuid' })
  @ApiOperation({ summary: 'Cancel a scheduled question reminder', description: 'Cancellation is allowed before processing starts. After that, the existing schedule and attempt records are kept to prevent duplicate sending.' })
  @ApiResponse({ status: 204, description: 'Schedule cancelled. No response body.' })
  @ApiResponse({ status: 409, description: 'Reminder already started or ended.' })
  async cancelQuestion(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.reminders.cancel(eventId, user.sub, user.role, 'QUESTION', questionId);
  }

  @Get('questions/:questionId/pending-preview')
  @ApiParam({ name: 'questionId', format: 'uuid' })
  @ApiOperation({ summary: 'Preview remaining guests eligible for a question reminder', description: 'Read-only preview of pending or accepted guests without an answer, with valid phone numbers and without a previous attempt for this question. Archived questions and closed reply windows are unavailable. An ended schedule returns an empty list.' })
  @ApiReminderResponse(200, QuestionReminderPreviewGuestDto, true)
  @ApiResponse({ status: 400, description: 'Event closed for RSVP reminders or question archived.' })
  previewQuestion(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.reminders.previewQuestion(eventId, questionId, user.sub, user.role);
  }

  @Get('pending-preview')
  @ApiOperation({ summary: 'Preview guests eligible for an RSVP reminder', description: 'Read-only list of guests with PENDING RSVP and a phone number. Requires event host or administrator. Does not send messages. Only published, unexpired events are eligible.' })
  @ApiReminderResponse(200, ReminderPreviewGuestDto, true)
  @ApiResponse({ status: 400, description: 'Event is not published, has started or expired, or the RSVP deadline has passed.' })
  @ApiResponse({ status: 403, description: 'Event management access or MESSAGING is required (PLAN_FEATURE_REQUIRED).' })
  async preview(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.guestsService.previewPendingReminders(eventId, user.sub, user.role);
  }
}

@ApiTags('RSVP Deadline')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid', description: 'Event ID. Event host or administrator only.' })
@ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
@ApiResponse({ status: 403, description: 'Event belongs to another host.' })
@ApiResponse({ status: 404, description: 'Event not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/rsvp-deadline')
export class RsvpDeadlineController {
  constructor(private readonly reminders: RsvpRemindersService) {}

  @Get()
  @ApiOperation({ summary: 'Read the RSVP reply deadline', description: 'A null deadline means the event has no configured RSVP cutoff.' })
  @ApiReminderResponse(200, RsvpDeadlineDto)
  get(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.reminders.getDeadline(eventId, user.sub, user.role);
  }

  @Put()
  @ApiOperation({ summary: 'Set or clear the RSVP reply deadline', description: 'New or updated public RSVP replies are rejected at the cutoff. Existing replies remain. Set a future deadline no later than the event or expiry, or send null to clear it.' })
  @ApiReminderResponse(200, RsvpDeadlineDto)
  @ApiResponse({ status: 400, description: 'Invalid event ID or deadline.' })
  set(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: SetRsvpDeadlineDto) {
    return this.reminders.setDeadline(eventId, user.sub, user.role, dto.deadline === null ? null : new Date(dto.deadline));
  }
}
