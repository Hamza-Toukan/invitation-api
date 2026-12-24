import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, UseGuards, applyDecorators, type Type } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiOperation, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { BypassTransform } from '../../../core/interceptors/bypass-transform.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { CreateRsvpQuestionDto, ManagedRsvpQuestionDto, RsvpAnswersPageDto, RsvpAnswersQueryDto, RsvpQuestionSummaryDto } from '../dto/rsvp-question.dto';
import { RsvpQuestionsService } from '../services/rsvp-questions.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function ApiQuestionResult(status: number, model: Type<unknown>, array = false) {
  const item = { $ref: getSchemaPath(model) };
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
          data: array ? { type: 'array', items: item } : item,
        },
      },
    }),
  );
}

@ApiTags('RSVP Questions')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'eventId', format: 'uuid', description: 'Event ID. Reading questions, answers or summaries also accepts delegated RSVP_READ or RSVP_WRITE.' })
@ApiResponse({ status: 400, description: 'Invalid IDs, query parameters, or request body.' })
@ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
@ApiResponse({ status: 403, description: 'Event management access or the delegated RSVP permission for this route is required (COORDINATOR_PERMISSION_REQUIRED).' })
@ApiResponse({ status: 404, description: 'Event or question not found.' })
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId')
export class RsvpQuestionsController {
  constructor(private readonly questions: RsvpQuestionsService) {}

  @Post('rsvp-questions')
  @ApiOperation({ summary: 'Create a custom RSVP question', description: 'Active questions appear on the public invitation. Required questions must be answered when accepting. To replace a question, archive it and create a new one so historical answers keep their original meaning.' })
  @ApiQuestionResult(201, ManagedRsvpQuestionDto)
  create(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: CreateRsvpQuestionDto) {
    return this.questions.create(eventId, user.sub, user.role, dto);
  }

  @Get('rsvp-questions')
  @ApiOperation({ summary: 'List active and archived RSVP questions', description: 'Questions are sorted by creation time. An archived question has an archivedAt timestamp.' })
  @ApiQuestionResult(200, ManagedRsvpQuestionDto, true)
  list(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.questions.list(eventId, user.sub, user.role);
  }

  @Delete('rsvp-questions/:questionId')
  @HttpCode(204)
  @ApiParam({ name: 'questionId', format: 'uuid' })
  @ApiOperation({ summary: 'Archive an RSVP question', description: 'Hides the question from guests and keeps historical answers available to the host. Repeating the request on an archived question returns 204.' })
  @ApiResponse({ status: 204, description: 'Question archived. No response body.' })
  async archive(@Param('eventId', ParseUUIDPipe) eventId: string, @Param('questionId', ParseUUIDPipe) questionId: string, @CurrentUser() user: JwtPayload) {
    await this.questions.archive(eventId, questionId, user.sub, user.role);
  }

  @Get('rsvp-questions/summary/export-excel')
  @BypassTransform()
  @ApiOperation({
    summary: 'Download the RSVP answer summary as Excel',
    description: 'Requires REPORT_EXPORTS (403 PLAN_FEATURE_REQUIRED). Exports all active and archived questions in three worksheets: RSVP Summary, Option Counts, and Unanswered Guests. Counts include unused choices and yes/no options. Text questions have totals but no option rows. Every guest without a saved answer is included with their RSVP status, including declined guests. This export is not paginated.',
  })
  @ApiResponse({
    status: 200,
    description: 'Excel workbook returned as binary content outside the JSON response envelope.',
    headers: {
      'Content-Disposition': { schema: { type: 'string', example: 'attachment; filename="rsvp-summary-550e8400-e29b-41d4-a716-446655440000.xlsx"' } },
      'Cache-Control': { schema: { type: 'string', example: 'no-store' } },
      'Access-Control-Expose-Headers': { schema: { type: 'string', example: 'Content-Disposition' } },
    },
    content: { [EXCEL_CONTENT_TYPE]: { schema: { type: 'string', format: 'binary' } } },
  })
  async exportSummary(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.questions.exportSummaryToExcel(eventId, user.sub, user.role);
    reply
      .type(EXCEL_CONTENT_TYPE)
      .header('Content-Disposition', `attachment; filename="rsvp-summary-${eventId}.xlsx"`)
      .header('Cache-Control', 'no-store')
      .header('Access-Control-Expose-Headers', 'Content-Disposition')
      .send(file);
  }

  @Get('rsvp-questions/summary/export-pdf')
  @BypassTransform()
  @ApiOperation({
    summary: 'Download the RSVP answer summary as PDF',
    description: 'Requires REPORT_EXPORTS (403 PLAN_FEATURE_REQUIRED). Printable report for every active and archived question, with totals, counts including unused choices, and every guest with no saved answer alongside their current RSVP status. Text questions have totals only. Includes Arabic and English question and guest text. The PDF is not paginated at the API level.',
  })
  @ApiResponse({
    status: 200,
    description: 'PDF report returned as binary content outside the JSON response envelope.',
    headers: {
      'Content-Disposition': { schema: { type: 'string', example: 'attachment; filename="rsvp-summary-550e8400-e29b-41d4-a716-446655440000.pdf"' } },
      'Cache-Control': { schema: { type: 'string', example: 'no-store' } },
      'Access-Control-Expose-Headers': { schema: { type: 'string', example: 'Content-Disposition' } },
    },
    content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
  })
  async exportSummaryPdf(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.questions.exportSummaryToPdf(eventId, user.sub, user.role);
    reply
      .type('application/pdf')
      .header('Content-Disposition', `attachment; filename="rsvp-summary-${eventId}.pdf"`)
      .header('Cache-Control', 'no-store')
      .header('Access-Control-Expose-Headers', 'Content-Disposition')
      .send(file);
  }

  @Get('rsvp-questions/:questionId/summary')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'questionId', format: 'uuid', description: 'An active or archived question in this event.' })
  @ApiOperation({
    summary: 'Summarize answers to an RSVP question',
    description: 'Returns totals and counts per option across the event, plus a paginated list of guests with no stored answer. The list includes pending, accepted and declined guests with their current RSVP status. Text questions return totals without option groups. Archived questions use stored historical answers.',
  })
  @ApiQuestionResult(200, RsvpQuestionSummaryDto)
  summary(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: RsvpAnswersQueryDto,
  ) {
    return this.questions.getSummary(eventId, questionId, user.sub, user.role, query.page, query.limit);
  }

  @Get('rsvp-answers')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read guest answers grouped by guest', description: 'Lists guests with saved answers, including answers to archived questions. Pass page and limit and use hasMore to determine whether another page is available.' })
  @ApiQuestionResult(200, RsvpAnswersPageDto)
  answers(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Query() query: RsvpAnswersQueryDto) {
    return this.questions.listAnswers(eventId, user.sub, user.role, query.page, query.limit);
  }
}
