import {
  Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards, applyDecorators,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { InvitationPreviewDto, InvitationPreviewLinkDto } from './dto/invitation-preview.dto';
import { InvitationPreviewsService } from './invitation-previews.service';
import type { FastifyRequest } from 'fastify';
import { audioPlaybackUrl } from './bundled-audio';

function ApiPreviewResult(status: number, model: typeof InvitationPreviewDto | typeof InvitationPreviewLinkDto) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description: 'Preview result in the standard API response envelope.',
      headers: { 'Cache-Control': { schema: { type: 'string', example: 'no-store' } } },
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

@ApiTags('Invitation Preview')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid', description: 'Event identifier. Event host or administrator only.' })
@ApiResponse({ status: 400, description: 'Invalid event ID.' })
@ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
@ApiResponse({ status: 403, description: 'The event belongs to another host.' })
@ApiResponse({ status: 404, description: 'Event not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/preview')
export class InvitationPreviewManagementController {
  constructor(private readonly previews: InvitationPreviewsService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Issue a free 48-hour preview link', description: 'Creates or replaces the link for an unpaid draft. No request body or checkout is required. The previous link stops working when replaced.' })
  @ApiPreviewResult(201, InvitationPreviewLinkDto)
  @ApiResponse({ status: 409, description: 'The event is not an unpaid draft.' })
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    return this.previews.create(eventId, userId, role);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke the event preview link', description: 'Stops the current link from opening the preview. Returns 204 if no link exists.' })
  @ApiResponse({ status: 204, description: 'No active preview link. No response body.' })
  revoke(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    return this.previews.revoke(eventId, userId, role);
  }
}

@ApiTags('Invitation Preview')
@Controller('invitation-previews')
export class PublicInvitationPreviewController {
  constructor(private readonly previews: InvitationPreviewsService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @ApiParam({ name: 'token', description: 'The temporary token from the create response. This link grants access to anyone who has it.' })
  @ApiOperation({ summary: 'Open a temporary invitation preview', description: 'Returns the current draft design, location, music, and gallery. No login is required. Preview tokens do not grant access to guest accounts, responses, or other invitation routes.' })
  @ApiPreviewResult(200, InvitationPreviewDto)
  @ApiResponse({ status: 404, description: 'The link is invalid, expired, replaced, or revoked, or the event is no longer an unpaid draft.' })
  async open(@Param('token') token: string, @Req() request: FastifyRequest) {
    const preview = await this.previews.open(token);
    return { ...preview, event: { ...preview.event, musicUrl: audioPlaybackUrl(preview.event.musicUrl, request) } };
  }
}
