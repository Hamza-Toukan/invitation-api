import { applyDecorators, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, type Type, UnsupportedMediaTypeException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { COVER_IMAGE_MIME_TYPES } from '../../media/cover-image';
import { MUSIC_MIME_TYPE } from '../../media/music-file';
import {
  ListTemplateMediaDto, TemplateMediaAssetDto, TemplateMediaLinksDto, TemplateMediaPageDto,
  UpdateTemplateMediaDto, UploadTemplateMediaDto,
} from '../dto/template-media.dto';
import { TemplateMediaService } from '../services/template-media.service';

function ApiMediaResult(status: number, model: Type<unknown>) {
  return applyDecorators(ApiExtraModels(model), ApiResponse({
    status, description: 'Result in the standard API response envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' }, statusCode: { type: 'integer' },
        message: { type: 'string' }, timestamp: { type: 'string', format: 'date-time' },
        data: { $ref: getSchemaPath(model) },
      },
    },
  }));
}

@ApiTags('Admin - Media Library')
@ApiBearerAuth('JWT-auth')
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Administrator access required.' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('admin/media')
export class AdminTemplateMediaController {
  constructor(private readonly media: TemplateMediaService) {}

  @Get()
  @ApiOperation({ summary: 'Browse the central media library', description: 'Lists uploaded template images, covers, or music by kind, newest first. Public URLs can be previewed in the dashboard.' })
  @ApiMediaResult(200, TemplateMediaPageDto)
  @ApiResponse({ status: 400, description: 'Invalid media kind or pagination.' })
  list(@Query() query: ListTemplateMediaDto) {
    return this.media.list(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Upload reusable template media',
    description: 'Send raw file bytes and supply kind and label as query parameters. TEMPLATE_IMAGE and COVER_IMAGE accept JPEG, PNG, or WebP up to 5 MiB. MUSIC accepts MP3 up to 8 MiB. The API stores the file in R2 or in the local development store when enabled and returns an asset ID for template linking.',
    requestBody: {
      required: true,
      content: Object.fromEntries([...COVER_IMAGE_MIME_TYPES, MUSIC_MIME_TYPE].map(type => [type, { schema: { type: 'string', format: 'binary' } }])),
    },
  })
  @ApiMediaResult(201, TemplateMediaAssetDto)
  @ApiResponse({ status: 400, description: 'Invalid query parameters or file bytes do not match the content type.' })
  @ApiResponse({ status: 413, description: 'File exceeds the size limit.' })
  @ApiResponse({ status: 415, description: 'Send raw bytes with a supported Content-Type for the selected kind.' })
  @ApiResponse({ status: 503, description: 'R2 upload is unavailable or not configured.' })
  upload(@Query() query: UploadTemplateMediaDto, @Req() request: FastifyRequest) {
    if (!Buffer.isBuffer(request.body)) throw new UnsupportedMediaTypeException('Send raw image or MP3 bytes');
    return this.media.upload(query, request.body, request.headers['content-type']);
  }
}

@ApiTags('Admin - Media Library')
@ApiBearerAuth('JWT-auth')
@ApiResponse({ status: 401, description: 'Missing or invalid JWT.' })
@ApiResponse({ status: 403, description: 'Administrator access required.' })
@ApiResponse({ status: 404, description: 'Template or media asset not found.' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@Controller('admin/templates/:id/media')
export class AdminTemplateMediaLinksController {
  constructor(private readonly media: TemplateMediaService) {}

  @Get()
  @ApiOperation({ summary: 'Read the media linked to a template' })
  @ApiMediaResult(200, TemplateMediaLinksDto)
  get(@Param('id', ParseUUIDPipe) templateId: string) {
    return this.media.getLinks(templateId);
  }

  @Patch()
  @ApiOperation({
    summary: 'Link or unlink media on a template',
    description: 'Omitted slots retain their value. Send null to unlink a slot. Only IDs from this library with the matching kind can be linked. Updates are visible in the template preview. Invitation designs that already have a saved version keep their media defaults.',
  })
  @ApiMediaResult(200, TemplateMediaLinksDto)
  @ApiResponse({ status: 400, description: 'Empty update, invalid ID, or TEMPLATE_MEDIA_KIND_MISMATCH.' })
  update(@Param('id', ParseUUIDPipe) templateId: string, @Body() dto: UpdateTemplateMediaDto) {
    return this.media.updateLinks(templateId, dto);
  }
}
