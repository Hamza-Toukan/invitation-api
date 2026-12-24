import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UnsupportedMediaTypeException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { COVER_IMAGE_MIME_TYPES } from '../media/cover-image';
import { ApiReceptionResult } from '../guests/dto/reception.dto';
import { GalleryRevisionDto, GalleryRevisionResultDto, InvitationGalleryDto, ReorderInvitationGalleryDto } from './dto/invitation-gallery.dto';
import { InvitationGalleryService } from './invitation-gallery.service';

@ApiTags('Invitation Gallery')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid' })
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Event host or administrator required. Adding or publishing images requires gallery access (PLAN_FEATURE_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event or draft image not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/design/gallery')
export class InvitationGalleryController {
  constructor(private readonly gallery: InvitationGalleryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read and preview invitation gallery images', description: 'Returns ordered draft and published images, revision numbers and the event’s photo limit.' })
  @ApiReceptionResult(200, InvitationGalleryDto)
  get(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.gallery.get(eventId, user.sub, user.role);
  }

  @Post('upload')
  @ApiOperation({
    summary: 'Upload an image to the end of the gallery draft',
    description: 'Send raw JPEG, PNG or WebP bytes up to 5 MiB with expectedRevision in the query. The server assigns the file to the event. Guests only see published images.',
    requestBody: {
      required: true,
      content: Object.fromEntries(COVER_IMAGE_MIME_TYPES.map(mime => [mime, { schema: { type: 'string', format: 'binary' } }])),
    },
  })
  @ApiReceptionResult(201, GalleryRevisionResultDto)
  @ApiResponse({ status: 400, description: 'Invalid revision, invalid file (INVALID_GALLERY_IMAGE), or the gallery limit would be exceeded (PLAN_GALLERY_LIMIT_EXCEEDED).' })
  @ApiResponse({ status: 409, description: 'Draft changed (GALLERY_REVISION_CONFLICT) or event is closed for editing.' })
  @ApiResponse({ status: 413, description: 'Image exceeds 5 MiB.' })
  @ApiResponse({ status: 415, description: 'Unsupported image format.' })
  @ApiResponse({ status: 503, description: 'Storage unavailable.' })
  upload(
    @Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload,
    @Query() query: GalleryRevisionDto, @Req() request: FastifyRequest,
  ) {
    if (!Buffer.isBuffer(request.body)) throw new UnsupportedMediaTypeException('Send the image bytes as the request body');
    return this.gallery.upload(eventId, user.sub, user.role, query.expectedRevision, request.body, request.headers['content-type']);
  }

  @Put('order')
  @ApiOperation({ summary: 'Reorder the gallery draft', description: 'Send every draft image ID once in display order, with expectedRevision.' })
  @ApiReceptionResult(200, GalleryRevisionResultDto)
  @ApiResponse({ status: 400, description: 'IDs do not match the draft gallery (GALLERY_ORDER_INVALID), or the payload is invalid.' })
  @ApiResponse({ status: 409, description: 'Draft changed (GALLERY_REVISION_CONFLICT) or event is closed for editing.' })
  reorder(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: ReorderInvitationGalleryDto) {
    return this.gallery.reorder(eventId, user.sub, user.role, dto.expectedRevision, dto.imageIds);
  }

  @Delete('images/:imageId')
  @ApiParam({ name: 'imageId', format: 'uuid' })
  @ApiOperation({ summary: 'Remove an image from the draft gallery', description: 'Send expectedRevision in the query. If the image was already published, it remains visible until the draft is published.' })
  @ApiReceptionResult(200, GalleryRevisionResultDto)
  @ApiResponse({ status: 409, description: 'Draft changed (GALLERY_REVISION_CONFLICT) or event is closed for editing.' })
  remove(
    @Param('eventId', ParseUUIDPipe) eventId: string, @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentUser() user: JwtPayload, @Query() query: GalleryRevisionDto,
  ) {
    return this.gallery.remove(eventId, imageId, user.sub, user.role, query.expectedRevision);
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Apply the reviewed gallery to an active published invitation', description: 'Checks the current plan and expectedRevision before replacing the published gallery. First publication happens through checkout approval. The design must include GALLERY to display images.' })
  @ApiReceptionResult(200, GalleryRevisionResultDto)
  @ApiResponse({ status: 400, description: 'Invalid revision or the gallery exceeds the plan limit.' })
  @ApiResponse({ status: 409, description: 'Draft changed (GALLERY_REVISION_CONFLICT) or the event is not active and published.' })
  publish(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: GalleryRevisionDto) {
    return this.gallery.publish(eventId, user.sub, user.role, dto.expectedRevision);
  }
}
