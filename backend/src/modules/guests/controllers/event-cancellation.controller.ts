import { Body, Controller, Header, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import {
  ConfirmEventCancellationDto, EventCancellationPreviewDto, EventCancellationResultDto, PreviewEventCancellationDto,
} from '../dto/event-cancellation.dto';
import { EventCancellationService } from '../services/event-cancellation.service';
import { ApiDispatchResult } from './invitation-dispatch.controller';

@ApiTags('Event Cancellation')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid' })
@ApiResponse({ status: 400, description: 'Invalid input or event is not published and unexpired.' })
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Event owner only. Sending notices also requires MESSAGING (PLAN_FEATURE_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event or preview not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/cancellation')
export class EventCancellationController {
  constructor(private readonly cancellations: EventCancellationService) {}

  @Post('preview')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Preview cancellation and the WhatsApp recipients',
    description: 'Returns a 30-minute preview without cancelling the event. Defaults to notifying confirmed and pending guests, once per valid normalized number. Use notifyGuests: false to confirm without WhatsApp, including on plans without messaging.',
  })
  @ApiDispatchResult(201, EventCancellationPreviewDto)
  @ApiResponse({ status: 409, description: 'Event is already cancelled.' })
  preview(
    @Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: PreviewEventCancellationDto,
  ) {
    return this.cancellations.preview(eventId, user.sub, dto.notifyGuests, dto.note);
  }

  @Post('confirm')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Confirm cancellation, close replies and queue notices',
    description: 'Marks the event CANCELLED, stops scheduled and running reminders, and queues the previewed WhatsApp notices. The original invitation shows the cancellation and guest replies are retained. Repeating a successful confirmation returns the same result.',
  })
  @ApiDispatchResult(200, EventCancellationResultDto)
  @ApiResponse({ status: 409, description: 'Preview expired or changed, or recipient data changed (EVENT_CANCELLATION_PREVIEW_STALE).' })
  @ApiResponse({ status: 503, description: 'The selected WhatsApp cancellation delivery is not configured.' })
  async confirm(
    @Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: ConfirmEventCancellationDto,
  ) {
    const result = await this.cancellations.confirm(eventId, user.sub, dto.previewId);
    return { ...result, status: 'CANCELLED' as const };
  }
}
