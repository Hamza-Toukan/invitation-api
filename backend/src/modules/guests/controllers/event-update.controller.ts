import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import {
  ConfirmEventUpdateDto, EventUpdateConfirmedDto, EventUpdateListDto, EventUpdateListQueryDto,
  EventUpdatePreviewDto, EventUpdateStatusDto, PreviewEventUpdateDto,
} from '../dto/event-update.dto';
import { InvitationDispatchQueryDto } from '../dto/invitation-dispatch.dto';
import { EventUpdateService } from '../services/event-update.service';
import { ApiDispatchResult } from './invitation-dispatch.controller';

@ApiTags('WhatsApp Schedule Updates')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid' })
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Event management access is required. Preview and confirmation require MESSAGING (PLAN_FEATURE_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event or schedule change not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/updates/whatsapp')
export class EventUpdateController {
  constructor(private readonly updates: EventUpdateService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List schedule changes and cancellation notices', description: 'Find the current change ID or reopen WhatsApp delivery history. The kind field distinguishes schedule changes from cancellation.' })
  @ApiDispatchResult(200, EventUpdateListDto)
  list(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Query() query: EventUpdateListQueryDto) {
    return this.updates.list(eventId, user.sub, user.role, query.page, query.limit);
  }

  @Post(':changeId/preview')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'changeId', format: 'uuid' })
  @ApiOperation({
    summary: 'Preview recipients and the WhatsApp schedule update',
    description: 'One recipient per valid normalized phone, with confirmed guests prioritized for shared numbers. Returns the message and a preview ID valid for 30 minutes. Creates no queued messages.',
  })
  @ApiDispatchResult(201, EventUpdatePreviewDto)
  @ApiResponse({ status: 400, description: 'Invalid input or the event is no longer open for sending.' })
  @ApiResponse({ status: 409, description: 'The change was superseded or already confirmed.' })
  preview(
    @Param('eventId', ParseUUIDPipe) eventId: string, @Param('changeId', ParseUUIDPipe) changeId: string,
    @CurrentUser() user: JwtPayload, @Body() dto: PreviewEventUpdateDto,
  ) {
    return this.updates.preview(eventId, changeId, user.sub, user.role, dto.audience);
  }

  @Post(':changeId/confirm')
  @HttpCode(202)
  @ApiParam({ name: 'changeId', format: 'uuid' })
  @ApiOperation({
    summary: 'Confirm and queue a previewed WhatsApp update',
    description: 'Checks the preview, current schedule and recipient list. Queues one message per phone for the change. Repeating a successful confirmation returns the same queued count.',
  })
  @ApiDispatchResult(202, EventUpdateConfirmedDto)
  @ApiResponse({ status: 400, description: 'Invalid input or the event is no longer open for sending.' })
  @ApiResponse({ status: 409, description: 'Preview expired or was superseded, or recipients changed (EVENT_UPDATE_PREVIEW_STALE).' })
  @ApiResponse({ status: 503, description: 'WhatsApp delivery for event updates is not configured.' })
  confirm(
    @Param('eventId', ParseUUIDPipe) eventId: string, @Param('changeId', ParseUUIDPipe) changeId: string,
    @CurrentUser() user: JwtPayload, @Body() dto: ConfirmEventUpdateDto,
  ) {
    return this.updates.confirm(eventId, changeId, user.sub, user.role, dto.previewId);
  }

  @Get(':changeId')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'changeId', format: 'uuid' })
  @ApiOperation({
    summary: 'Track WhatsApp delivery for a schedule change or cancellation',
    description: 'Returns per-guest statuses and aggregate counts. The status filter affects only the paginated list. DELIVERED and READ require gateway callbacks. UNKNOWN is an unconfirmed outcome and is never automatically resent.',
  })
  @ApiDispatchResult(200, EventUpdateStatusDto)
  status(
    @Param('eventId', ParseUUIDPipe) eventId: string, @Param('changeId', ParseUUIDPipe) changeId: string,
    @CurrentUser() user: JwtPayload, @Query() query: InvitationDispatchQueryDto,
  ) {
    return this.updates.status(eventId, changeId, user.sub, user.role, query.page, query.limit, query.status);
  }
}
