import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Header,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiExtraModels,
  getSchemaPath,
} from '@nestjs/swagger';
import { RsvpService } from '../services/rsvp.service';
import { SubmitRsvpDto, CreateWishDto } from '../dto';
import { RsvpAnswerDto, RsvpQuestionDto } from '../dto/rsvp-question.dto';
import { InvitationDesignSnapshotDto } from '../../events/dto/invitation-design.dto';
import type { FastifyRequest } from 'fastify';
import { invitationMediaUrls } from '../../events/template-catalog';
import { PreviewTemplateDto } from '../../events/dto/invitation-preview.dto';

@ApiTags('Public Invitations')
@ApiExtraModels(RsvpQuestionDto, RsvpAnswerDto, InvitationDesignSnapshotDto, PreviewTemplateDto)
@Controller('invitations')
export class InvitationPublicController {
  constructor(private readonly rsvpService: RsvpService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Fetch invitation details by secret token',
    description:
      'Includes the reply cutoff and active RSVP questions. event.design is the published invitation design when available. A cancelled invitation remains readable with rsvpOpen false and the public cancellation message.',
  })
  @ApiResponse({
    status: 200, description: 'Invitation details in the standard response envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            guest: {
              type: 'object',
              additionalProperties: true,
              properties: { rsvpAnswers: { type: 'array', items: { $ref: getSchemaPath(RsvpAnswerDto) } } },
            },
            event: {
              type: 'object',
              required: ['date', 'timeZone', 'status', 'rsvpOpen', 'cancellation', 'rsvpDeadline', 'rsvpQuestions'],
              additionalProperties: true,
              properties: {
                date: { type: 'string', format: 'date-time', description: 'Exact event time in UTC.' },
                timeZone: { type: 'string', example: 'Asia/Amman', description: 'IANA timezone of the event venue.' },
                status: { type: 'string', enum: ['PUBLISHED', 'CANCELLED'] },
                rsvpOpen: { type: 'boolean' },
                design: { nullable: true, allOf: [{ $ref: getSchemaPath(InvitationDesignSnapshotDto) }] },
                template: { $ref: getSchemaPath(PreviewTemplateDto) },
                coverImageUrl: { type: 'string', format: 'uri', nullable: true, description: 'Published cover image.' },
                gallery: {
                  type: 'array', description: 'Published gallery images, in display order.',
                  items: { type: 'object', properties: {
                    id: { type: 'string', format: 'uuid' }, imageUrl: { type: 'string', format: 'uri' }, order: { type: 'integer' },
                  } },
                },
                musicUrl: { type: 'string', format: 'uri', nullable: true, description: 'Published invitation music.' },
                cancellation: {
                  type: 'object', nullable: true,
                  properties: {
                    cancelledAt: { type: 'string', format: 'date-time' },
                    message: { type: 'string' },
                  },
                },
                rsvpDeadline: { type: 'string', format: 'date-time', nullable: true, example: '2027-04-20T12:00:00.000Z' },
                rsvpQuestions: { type: 'array', items: { $ref: getSchemaPath(RsvpQuestionDto) } },
              },
            },
          },
        },
      },
    },
  })
  async getInvitation(@Param('token') token: string, @Req() request: FastifyRequest) {
    const invitation = await this.rsvpService.getInvitationByToken(token);
    return { ...invitation, event: invitationMediaUrls(invitation.event, request) };
  }

  @Post(':token/rsvp')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Submit or update RSVP attendance decision',
    description:
      'Accept or decline before the RSVP cutoff. On acceptance, send answers for the active required questions. Omitting answers preserves saved active answers, and providing the array replaces them. Declining clears active answers and does not require answering questions.',
  })
  @ApiResponse({
    status: 201, description: 'RSVP and answers saved together.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: 201 },
        message: { type: 'string' },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            guest: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                name: { type: 'string' },
                status: { type: 'string', enum: ['ACCEPTED', 'DECLINED'] },
                companionsConfirmed: { type: 'integer' },
                rsvpAnswers: { type: 'array', items: { $ref: getSchemaPath(RsvpAnswerDto) } },
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'A required answer is missing, an option is invalid, or a question is duplicate, archived or belongs to another event.' })
  @ApiResponse({ status: 404, description: 'Invitation token is invalid or invitation is unavailable.' })
  @ApiResponse({ status: 409, description: 'Event cancelled (EVENT_CANCELLED), the RSVP deadline passed, or the reply changed during the update.' })
  async submitRsvp(
    @Param('token') token: string,
    @Body() dto: SubmitRsvpDto,
  ) {
    return this.rsvpService.submitRsvp(token, dto);
  }

  @Post(':token/wishes')
  @ApiOperation({
    summary: 'Send congratulatory wish to event guestbook',
    description:
      'Allows guests to post digital wishes and prayers to the couple or hosts.',
  })
  @ApiResponse({ status: 201, description: 'Wish published to guestbook' })
  async submitWish(
    @Param('token') token: string,
    @Body() dto: CreateWishDto,
  ) {
    return this.rsvpService.submitWish(token, dto);
  }

  @Get(':token/wishes')
  @ApiOperation({
    summary: 'Get all guestbook wishes for this invitation event',
    description: 'Retrieves approved congratulations messages displayed on the invitation page.',
  })
  @ApiResponse({ status: 200, description: 'List of guest wishes' })
  async getWishes(@Param('token') token: string) {
    return this.rsvpService.getEventWishes(token);
  }
}
