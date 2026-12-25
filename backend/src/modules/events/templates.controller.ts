import { applyDecorators, Controller, Get, Header, NotFoundException, Param, ParseEnumPipe, Query, Req, StreamableFile, type Type } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiExtraModels, ApiProperty, OmitType, PartialType, PickType, getSchemaPath } from '@nestjs/swagger';
import { TemplateCategory, type Prisma } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { isUUID } from 'class-validator';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { BUILT_IN_TEMPLATE_CATALOG, templateAssetUrl, templateMediaFields, templateMediaUrls, type TemplateMedia } from './template-catalog';
import { designDefaults } from './invitation-design.config';
import { PreviewEventDto } from './dto/invitation-preview.dto';
import { CreateEventDto } from './dto/create-event.dto';
import { DEFAULT_EVENT_TIME_ZONE } from './event-time';
import { BypassTransform } from '../../core/interceptors/bypass-transform.decorator';

class CatalogTemplateDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() nameAr: string;
  @ApiProperty() nameEn: string;
  @ApiProperty({ type: String, nullable: true }) subtitleAr: string | null;
  @ApiProperty({ type: String, nullable: true }) subtitleEn: string | null;
  @ApiProperty() slug: string;
  @ApiProperty({ enum: TemplateCategory }) category: TemplateCategory;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) previewImageUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) defaultCoverUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) defaultMusicUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true, description: 'Alias retained for existing integrations.' }) preview_image_url: string | null;
  @ApiProperty({ example: '/api/v1/templates/classic-royal-wedding/preview' }) previewPath: string;
  @ApiProperty({ type: 'object', additionalProperties: true }) default_config: unknown;
}

class CatalogTemplateDetailDto extends CatalogTemplateDto {
  @ApiProperty({ example: true }) is_active: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}

class CatalogPreviewEventDto extends OmitType(PreviewEventDto, ['date'] as const) {
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'The supplied event date as UTC. Null until a date is selected.' }) date: Date | null;
}

class CatalogPreviewQueryDto extends PartialType(PickType(CreateEventDto, ['eventDate', 'timeZone', 'eventTitle', 'locationName'] as const)) {}

class CatalogPreviewDto {
  @ApiProperty({ example: true }) isPreview: boolean;
  @ApiProperty({ example: false }) rsvpOpen: boolean;
  @ApiProperty({ type: CatalogPreviewEventDto }) event: CatalogPreviewEventDto;
}

function ApiCatalogResult(model: Type<unknown>, isArray = false) {
  const item = { $ref: getSchemaPath(model) };
  return applyDecorators(ApiExtraModels(model), ApiResponse({
    status: 200,
    description: 'Result in the standard API response envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' }, statusCode: { type: 'integer' },
        message: { type: 'string' }, timestamp: { type: 'string', format: 'date-time' },
        data: isArray ? { type: 'array', items: item } : item,
      },
    },
  }));
}

@ApiTags('Templates')
@Controller('templates')
export class TemplatesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'List active invitation templates',
    description: 'Unified catalog of selectable templates, including the seven wedding designs from the public gallery. Returns localized card copy, an image URL, and a read-only preview path. Filter by WEDDING, ENGAGEMENT, or GRADUATION.',
  })
  @ApiQuery({ name: 'category', enum: TemplateCategory, required: false })
  @ApiCatalogResult(CatalogTemplateDto, true)
  @ApiResponse({ status: 400, description: 'Unknown category.' })
  async getActiveTemplates(
    @Req() request: FastifyRequest,
    @Query('category', new ParseEnumPipe(TemplateCategory, { optional: true })) category?: TemplateCategory,
  ) {
    const templates = await this.prisma.template.findMany({
      where: {
        is_active: true,
        ...(category ? { category } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { slug: 'asc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        category: true,
        preview_image_url: true,
        default_config: true,
        ...templateMediaFields,
      },
    });
    return templates.map(template => this.catalogEntry(template, request));
  }

  @Get('assets/:filename')
  @BypassTransform()
  @Header('Cache-Control', 'public, max-age=86400')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  @ApiOperation({ summary: 'Download a bundled template image', description: 'Public image for a platform template. Use the previewImageUrl returned by the catalog.' })
  @ApiResponse({ status: 200, description: 'Template image', content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 404, description: 'Image is not in the bundled template catalog.' })
  async getImage(@Param('filename') filename: string) {
    if (!/^[a-z0-9-]+\.jpg$/.test(filename)) throw new NotFoundException('Template image not found');
    try {
      const bytes = await readFile(join(__dirname, 'template-images', filename));
      return new StreamableFile(bytes, { type: 'image/jpeg' });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        throw new NotFoundException('Template image not found');
      }
      throw error;
    }
  }

  @Get(':slugOrId/preview')
  @ApiOperation({
    summary: 'Preview a template before creating an event',
    description: 'Returns the template’s layout, copy and media with optional eventTitle, eventDate, timeZone and locationName supplied by the caller. Without those values it uses the catalog title and leaves the date and venue empty. This does not create a draft or accept RSVP.',
  })
  @ApiCatalogResult(CatalogPreviewDto)
  @ApiResponse({ status: 400, description: 'Invalid preview date, timezone or details.' })
  @ApiResponse({ status: 404, description: 'Active template not found.' })
  async preview(@Param('slugOrId') slugOrId: string, @Query() query: CatalogPreviewQueryDto, @Req() request: FastifyRequest) {
    const template = await this.findActiveTemplate(slugOrId);
    const catalogEntry = this.catalogEntry(template, request);
    const title = query.eventTitle?.trim() || catalogEntry.nameAr;
    return {
      isPreview: true,
      rsvpOpen: false,
      event: {
        title, date: query.eventDate ? new Date(query.eventDate) : null,
        timeZone: query.timeZone ?? DEFAULT_EVENT_TIME_ZONE, locationName: query.locationName?.trim() || null,
        locationCoordinates: null, locationUrl: null, musicUrl: catalogEntry.defaultMusicUrl,
        coverImageUrl: catalogEntry.defaultCoverUrl ?? catalogEntry.previewImageUrl, customConfig: template.default_config,
        design: designDefaults(template, title),
        template: { slug: template.slug, category: template.category, config: template.default_config, previewImageUrl: catalogEntry.previewImageUrl },
        gallery: [],
      },
    };
  }

  @Get(':slugOrId')
  @ApiOperation({
    summary: 'Get template details by slug or ID',
    description: 'Retrieves template configuration and details.',
  })
  @ApiCatalogResult(CatalogTemplateDetailDto)
  @ApiResponse({ status: 404, description: 'Template not found' })
  async getTemplate(@Param('slugOrId') slugOrId: string, @Req() request: FastifyRequest) {
    return this.catalogEntry(await this.findActiveTemplate(slugOrId), request);
  }

  private async findActiveTemplate(slugOrId: string) {
    const template = await this.prisma.template.findFirst({
      where: {
        is_active: true,
        ...(isUUID(slugOrId) ? { id: slugOrId } : { slug: slugOrId }),
      },
      include: templateMediaFields,
    });
    if (!template) throw new NotFoundException('Template not found');
    return template;
  }

  private catalogEntry<T extends TemplateMedia & {
    slug: string;
    name: string;
    preview_image_url: string | null;
    default_config: Prisma.JsonValue;
  }>(template: T, request: FastifyRequest) {
    const builtIn = BUILT_IN_TEMPLATE_CATALOG.get(template.slug);
    const config = template.default_config;
    const catalog = config && typeof config === 'object' && !Array.isArray(config) ? config.catalog : null;
    const localizedText = (field: string) => {
      const value = catalog && typeof catalog === 'object' && !Array.isArray(catalog) ? catalog[field] : null;
      return typeof value === 'string' && value.trim() ? value.trim() : null;
    };
    const { previewAsset, coverAsset, musicAsset, ...item } = template;
    const media = templateMediaUrls({ previewAsset, coverAsset, musicAsset, preview_image_url: template.preview_image_url });
    const previewImageUrl = templateAssetUrl(media.previewImageUrl, request);
    return {
      ...item,
      nameAr: localizedText('nameAr') ?? builtIn?.nameAr ?? template.name,
      nameEn: localizedText('nameEn') ?? builtIn?.nameEn ?? template.name,
      subtitleAr: localizedText('subtitleAr'),
      subtitleEn: localizedText('subtitleEn'),
      preview_image_url: previewImageUrl,
      previewImageUrl,
      defaultCoverUrl: media.defaultCoverUrl,
      defaultMusicUrl: media.defaultMusicUrl,
      previewPath: `/api/v1/templates/${encodeURIComponent(template.slug)}/preview`,
    };
  }
}
