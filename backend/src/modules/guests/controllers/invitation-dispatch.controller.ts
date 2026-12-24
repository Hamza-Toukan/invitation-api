import { Body, Controller, Get, Header, Headers, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards, applyDecorators, type Type } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import {
  InvitationDeliveryCallbackDto, InvitationDispatchQueryDto, InvitationDispatchStatusDto,
  InvitationPreviewDto, QueueInvitationsDto, QueueInvitationsResultDto,
  RetryInvitationDto, RetryInvitationResultDto,
} from '../dto/invitation-dispatch.dto';
import { InvitationDispatchService } from '../services/invitation-dispatch.service';
import { EventUpdateService } from '../services/event-update.service';

export function ApiDispatchResult(status: number, model: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status, description: 'Result in the standard response envelope.',
      schema: {
        type: 'object',
        required: ['success', 'statusCode', 'message', 'timestamp', 'data'],
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: status },
          message: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          data: { $ref: getSchemaPath(model) },
        },
      },
    }),
  );
}

@ApiTags('WhatsApp Invitations')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid', description: 'Event host or administrator only.' })
@ApiResponse({ status: 400, description: 'Invalid event ID, selection, query or event status.' })
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Event management access is required. Preview, queue and retry also require MESSAGING (PLAN_FEATURE_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/invitations/whatsapp')
export class InvitationDispatchController {
  constructor(private readonly dispatch: InvitationDispatchService) {}

  @Get('preview')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Preview guests eligible for a WhatsApp invitation', description: 'For a published, upcoming event. Lists guests with a valid phone who have not declined and do not already have an invitation dispatch. Does not send or queue messages.' })
  @ApiDispatchResult(200, InvitationPreviewDto)
  preview(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.dispatch.preview(eventId, user.sub, user.role);
  }

  @Post()
  @HttpCode(202)
  @ApiOperation({ summary: 'Queue personalized WhatsApp invitations', description: 'Send an empty object to queue all eligible guests, or pass selected guestIds. Each guest gets an individual invitation link. Repeated or overlapping selections cannot create another dispatch for the same guest record. Delivery is asynchronous.' })
  @ApiDispatchResult(202, QueueInvitationsResultDto)
  @ApiResponse({ status: 503, description: 'WhatsApp delivery is disabled or the gateway, template or invitation origin is not configured.' })
  enqueue(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: QueueInvitationsDto) {
    return this.dispatch.enqueue(eventId, user.sub, user.role, dto.guestIds);
  }

  @Post(':dispatchId/retry')
  @HttpCode(202)
  @ApiParam({ name: 'dispatchId', format: 'uuid', description: 'Stable dispatch id from the status list.' })
  @ApiOperation({
    summary: 'Retry a confirmed failed WhatsApp invitation',
    description: 'Queue a new attempt for one confirmed failure with the guest’s current phone number and original invitation link. Send the failed attemptId from the status list. Only one retry can be queued for that attempt.',
  })
  @ApiDispatchResult(202, RetryInvitationResultDto)
  @ApiResponse({ status: 404, description: 'Event or invitation dispatch not found.' })
  @ApiResponse({ status: 409, description: 'The attempt was replaced, was not a confirmed failure, or the guest state changed.' })
  @ApiResponse({ status: 503, description: 'WhatsApp delivery is disabled or not configured.' })
  retry(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('dispatchId', ParseUUIDPipe) dispatchId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: RetryInvitationDto,
  ) {
    return this.dispatch.retry(eventId, dispatchId, dto.attemptId, user.sub, user.role);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Track WhatsApp invitation dispatches', description: 'Current per-guest sending, delivery and read status and totals. Delivery and read require gateway callbacks. The optional status filter affects the paginated list only.' })
  @ApiDispatchResult(200, InvitationDispatchStatusDto)
  status(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Query() query: InvitationDispatchQueryDto) {
    return this.dispatch.getStatus(eventId, user.sub, user.role, query.page, query.limit, query.status);
  }
}

@ApiTags('WhatsApp Invitations')
@ApiBearerAuth('invitation-webhook')
@Controller('webhooks/invitation-whatsapp')
export class InvitationDeliveryCallbackController {
  constructor(private readonly dispatch: InvitationDispatchService, private readonly updates: EventUpdateService) {}

  @Post()
  @HttpCode(204)
  @ApiOperation({ summary: 'Receive WhatsApp invitation, schedule update or cancellation delivery status', description: 'Authenticate with the configured callback secret. Send the dispatchId from the outbound request. A callback for an archived invitation attempt is acknowledged without changing the active attempt.' })
  @ApiResponse({ status: 204, description: 'Callback recorded or already applied.' })
  @ApiResponse({ status: 400, description: 'Invalid callback body.' })
  @ApiResponse({ status: 401, description: 'Invalid gateway credentials.' })
  @ApiResponse({ status: 404, description: 'Dispatch does not exist.' })
  @ApiResponse({ status: 503, description: 'Callback secret not configured.' })
  async callback(@Headers('authorization') authorization: string | undefined, @Body() dto: InvitationDeliveryCallbackDto) {
    try {
      await this.dispatch.applyDeliveryStatus(authorization, dto.dispatchId, dto.status, dto.messageId);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      await this.updates.applyDeliveryStatus(dto.dispatchId, dto.status, dto.messageId);
    }
  }
}
