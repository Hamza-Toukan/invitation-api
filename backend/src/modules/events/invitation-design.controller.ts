import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards, applyDecorators, type Type } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { InvitationDesignOptionsDto, InvitationDesignStateDto, PublishInvitationDesignDto, SaveInvitationDesignDto } from './dto/invitation-design.dto';
import { FullInvitationPreviewDto, InvitationDesignPreviewDto, PublishedFullInvitationDto, PublishFullInvitationDto } from './dto/invitation-preview.dto';
import { InvitationDesignService } from './invitation-design.service';
import { invitationMediaUrls } from './template-catalog';

function ApiDesignResult(model: Type<unknown>) {
  return applyDecorators(ApiExtraModels(model), ApiResponse({
    status: 200, description: 'Result in the standard API response envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string' },
        data: { $ref: getSchemaPath(model) },
        timestamp: { type: 'string', format: 'date-time' },
      },
    },
  }));
}

@ApiTags('Invitation Design')
@Controller('templates')
export class TemplateDesignOptionsController {
  constructor(private readonly design: InvitationDesignService) {}

  @Get(':slugOrId/design-options')
  @ApiOperation({
    summary: 'Read invitation template editor options',
    description: 'Returns the active template’s default text, palette and font plus its category-specific editor choices and ordered sections. GALLERY requires PHOTO_GALLERY at publication.',
  })
  @ApiDesignResult(InvitationDesignOptionsDto)
  @ApiResponse({ status: 404, description: 'Active template not found.' })
  options(@Param('slugOrId') slugOrId: string) {
    return this.design.options(slugOrId);
  }
}

@ApiTags('Invitation Design')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid' })
@ApiResponse({ status: 400, description: 'Invalid request.' })
@ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
@ApiResponse({ status: 403, description: 'Event management access or the required plan feature is missing (PLAN_FEATURE_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/design')
export class InvitationDesignController {
  constructor(private readonly design: InvitationDesignService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read the design draft and published revision', description: 'Starts at revision 0 with template defaults until the first design save. Host or administrator only.' })
  @ApiDesignResult(InvitationDesignStateDto)
  get(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.design.get(eventId, user.sub, user.role);
  }

  @Patch()
  @ApiOperation({
    summary: 'Save edits to the invitation design draft',
    description: 'Send expectedRevision and the fields to change. Use the template design options for allowed text fields, fonts and sections. The sections array replaces the display order and must include COVER. This saves a draft for preview or checkout. Published invitations keep their current design until it is applied.',
  })
  @ApiDesignResult(InvitationDesignStateDto)
  @ApiResponse({ status: 400, description: 'Invalid input or an option unavailable for this template (DESIGN_OPTION_UNSUPPORTED).' })
  @ApiResponse({ status: 409, description: 'The revision changed (DESIGN_REVISION_CONFLICT) or the event is closed for edits.' })
  save(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: SaveInvitationDesignDto) {
    return this.design.save(eventId, user.sub, user.role, dto);
  }

  @Get('preview')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Preview the latest invitation design draft',
    description: 'An authenticated preview for the host or administrator, before checkout or before applying changes to a published invitation. Does not include personal guest data.',
  })
  @ApiDesignResult(InvitationDesignPreviewDto)
  async preview(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Req() request: FastifyRequest) {
    const preview = await this.design.preview(eventId, user.sub, user.role);
    return { ...preview, event: invitationMediaUrls(preview.event, request) };
  }

  @Get('full-preview')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Preview the complete invitation before publishing',
    description: 'Returns the same invitation layout data available to guests, using the saved draft text, colors, cover, music and ordered gallery. Available to the host or administrator. Returns a previewVersion for publish-all and includes no guest data.',
  })
  @ApiDesignResult(FullInvitationPreviewDto)
  async fullPreview(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Req() request: FastifyRequest) {
    const preview = await this.design.fullPreview(eventId, user.sub, user.role);
    return { ...preview, event: invitationMediaUrls(preview.event, request) };
  }

  @Post('publish-all')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish the reviewed invitation in one operation',
    description: 'Send previewVersion from full-preview. Applies the saved text, colors, cover, music and ordered gallery atomically on the existing guest links. Requires an active published event. First publication still happens through checkout approval.',
  })
  @ApiDesignResult(PublishedFullInvitationDto)
  @ApiResponse({ status: 400, description: 'Invalid payload or the gallery exceeds the plan limit (PLAN_GALLERY_LIMIT_EXCEEDED).' })
  @ApiResponse({ status: 409, description: 'The preview changed (INVITATION_PREVIEW_CONFLICT) or the invitation is not active and published.' })
  publishAll(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: PublishFullInvitationDto) {
    return this.design.publishAll(eventId, user.sub, user.role, dto.previewVersion);
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish a reviewed design revision on an active invitation',
    description: 'Send expectedRevision from the preview. Applies the saved design to the existing guest links. The first publication of an unpaid draft still requires normal checkout approval.',
  })
  @ApiDesignResult(InvitationDesignStateDto)
  @ApiResponse({ status: 409, description: 'The revision changed, no design draft is saved, or the event is not an active published event.' })
  publish(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: PublishInvitationDesignDto) {
    return this.design.publish(eventId, user.sub, user.role, dto.expectedRevision);
  }
}
