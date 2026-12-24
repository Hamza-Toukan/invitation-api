import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UnsupportedMediaTypeException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { COVER_IMAGE_MIME_TYPES } from '../media/cover-image';
import { CoverRevisionDto, InvitationCoverDto } from './dto/invitation-cover.dto';
import { InvitationCoverService } from './invitation-cover.service';

@ApiTags('Invitation Cover')
@ApiBearerAuth('JWT-auth')
@ApiExtraModels(InvitationCoverDto)
@ApiParam({ name: 'eventId', format: 'uuid' })
@ApiResponse({
  status: 200, description: 'Cover state in the standard response envelope.',
  schema: {
    type: 'object',
    properties: {
      success: { type: 'boolean' }, statusCode: { type: 'integer' }, message: { type: 'string' },
      timestamp: { type: 'string', format: 'date-time' }, data: { $ref: getSchemaPath(InvitationCoverDto) },
    },
  },
})
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Event host or administrator access required.' })
@ApiResponse({ status: 404, description: 'Event not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/design/cover')
export class InvitationCoverController {
  constructor(private readonly cover: InvitationCoverService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read and preview the invitation cover', description: 'Returns the draft and published cover URLs and their revisions for any template.' })
  get(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.cover.get(eventId, user.sub, user.role);
  }

  @Put()
  @ApiOperation({
    summary: 'Upload a cover image and save it to the event draft',
    description: 'Send the raw JPEG, PNG or WebP file, up to 5 MiB, with the expectedRevision query parameter. The server stores it under this event. No external URLs or storage keys are accepted.',
    requestBody: {
      required: true,
      content: Object.fromEntries(COVER_IMAGE_MIME_TYPES.map(mime => [mime, { schema: { type: 'string', format: 'binary' } }])),
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid revision or file contents (INVALID_COVER_IMAGE).' })
  @ApiResponse({ status: 409, description: 'Cover changed (COVER_REVISION_CONFLICT) or the event is closed for edits.' })
  @ApiResponse({ status: 413, description: 'Image exceeds 5 MiB.' })
  @ApiResponse({ status: 415, description: 'Unsupported image type.' })
  @ApiResponse({ status: 503, description: 'Object storage is unavailable or not configured.' })
  upload(
    @Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload,
    @Query() query: CoverRevisionDto, @Req() request: FastifyRequest,
  ) {
    if (!Buffer.isBuffer(request.body)) throw new UnsupportedMediaTypeException('Send the image bytes as the request body');
    return this.cover.upload(eventId, user.sub, user.role, query.expectedRevision, request.body, request.headers['content-type']);
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Apply the reviewed cover to a published invitation', description: 'Send the cover revision you previewed. This applies the cover on the same guest links. Initial publication still happens at payment approval.' })
  @ApiResponse({ status: 400, description: 'Invalid revision.' })
  @ApiResponse({ status: 409, description: 'Cover revision changed, no cover is saved, or the event is not active and published.' })
  publish(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: CoverRevisionDto) {
    return this.cover.publish(eventId, user.sub, user.role, dto.expectedRevision);
  }
}
