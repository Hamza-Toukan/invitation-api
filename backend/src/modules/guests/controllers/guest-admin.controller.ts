import {
  BadRequestException,
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Res,
  HttpStatus,
  HttpCode,
  Header,
  applyDecorators,
  type Type,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiParam,
  getSchemaPath,
} from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { BypassTransform } from '../../../core/interceptors/bypass-transform.decorator';
import { GuestsService } from '../services/guests.service';
import { GuestFollowUpService } from '../services/guest-follow-up.service';
import { ConfirmGuestImportDto, GuestImportPreviewDto } from '../dto/guest-import.dto';
import { GuestFollowUpDto, QueryGuestFollowUpDto } from '../dto/guest-follow-up.dto';
import {
  CreateGuestDto,
  BatchCreateGuestsDto,
  QueryGuestsDto,
  AttendanceSummaryDto,
  UpdateGuestDto,
  UpdatedGuestDto,
} from '../dto';

function ApiGuestResult(status: number, model: Type<unknown>) {
  return applyDecorators(ApiExtraModels(model), ApiResponse({
    status,
    description: 'Result in the standard response envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: status },
        message: { type: 'string' },
        timestamp: { type: 'string', format: 'date-time' },
        data: { $ref: getSchemaPath(model) },
      },
    },
  }));
}

@ApiTags('Host Guests')
@ApiBearerAuth('JWT-auth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/guests')
export class GuestAdminController {
  constructor(private readonly guestsService: GuestsService, private readonly followUps: GuestFollowUpService) {}

  @Post()
  @ApiOperation({
    summary: 'Add an individual guest to event',
    description:
      'Creates a guest record. Delegated access requires GUESTS_WRITE. The invitation token and QR hash are only returned to the host or administrator.',
  })
  @ApiResponse({ status: 201, description: 'Guest successfully created' })
  @ApiResponse({ status: 403, description: 'GUESTS_WRITE permission required (COORDINATOR_PERMISSION_REQUIRED).' })
  @ApiResponse({ status: 400, description: 'Invalid input or paid guest limit exceeded (PLAN_GUEST_LIMIT_EXCEEDED).' })
  async createGuest(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateGuestDto,
  ) {
    return this.guestsService.createGuest(eventId, user.sub, dto, user.role);
  }

  @Post('batch')
  @ApiOperation({
    summary: 'Batch add multiple guests',
    description: 'Creates up to 200 guests in one transaction. Delegated access requires GUESTS_WRITE. Invitation tokens and QR hashes are only returned to the host or administrator.',
  })
  @ApiResponse({ status: 201, description: 'Batch guests created successfully' })
  @ApiResponse({ status: 403, description: 'GUESTS_WRITE permission required (COORDINATOR_PERMISSION_REQUIRED).' })
  @ApiResponse({ status: 400, description: 'Invalid input or paid guest limit exceeded (PLAN_GUEST_LIMIT_EXCEEDED). No guests are added on a limit error.' })
  async createGuestsBatch(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: BatchCreateGuestsDto,
  ) {
    return this.guestsService.createGuestsBatch(eventId, user.sub, dto, user.role);
  }

  @Post(['import-excel/preview', 'import-excel'])
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Preview an Excel guest import before confirmation',
    description:
      'Event owner only. Upload the first worksheet of an .xlsx file as raw binary or in the multipart file field. Use a column headed name, phone, phone number, or رقم الهاتف. Phone-only rows receive the editable name ضيف. A phone number already in the event or repeated after a valid row is marked as a duplicate. Only valid rows count toward the quota. When canConfirm is true, use previewId to confirm within 30 minutes. This upload creates no guests. Both upload paths return a preview. Maximum body: 5 MiB.',
    requestBody: {
      required: true,
      content: {
        'application/octet-stream': { schema: { type: 'string', format: 'binary' } },
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } },
        'multipart/form-data': {
          schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
        },
      },
    },
  })
  @ApiGuestResult(201, GuestImportPreviewDto)
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiResponse({ status: 400, description: 'Invalid workbook, unsupported header, or no data rows.' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Only the event owner can preview the upload.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  @ApiResponse({ status: 413, description: 'Upload exceeds the request size limit.' })
  async previewImportExcel(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Req() req: FastifyRequest,
  ) {
    if (!Buffer.isBuffer(req.body)) throw new BadRequestException('An Excel file is required');
    let buffer = req.body;
    const contentType = req.headers['content-type'];
    if (contentType?.toLowerCase().startsWith('multipart/form-data')) {
      const form = await new Request('http://localhost', {
        method: 'POST',
        headers: { 'content-type': contentType },
        body: new Uint8Array(buffer),
      }).formData().catch(() => {
        throw new BadRequestException('Invalid multipart file upload');
      });
      const file = form.get('file');
      if (!file || typeof file === 'string') throw new BadRequestException('Upload the Excel workbook in the file field');
      buffer = Buffer.from(await file.arrayBuffer());
    }

    return this.guestsService.previewGuestImport(eventId, user.sub, buffer);
  }

  @Post('import-excel/:previewId/confirm')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Confirm an Excel guest import',
    description: 'Event owner only. Saves all valid rows from a confirmable preview in one transaction. Rechecks duplicate phones and guest slots against the current event. Confirming the same preview again returns the original import count within its lifetime.',
  })
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'previewId', format: 'uuid' })
  @ApiGuestResult(200, ConfirmGuestImportDto)
  @ApiResponse({ status: 400, description: 'Invalid ID or paid guest limit exceeded (PLAN_GUEST_LIMIT_EXCEEDED).' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Only the event owner can confirm the import.' })
  @ApiResponse({ status: 404, description: 'Event or preview not found, or the expired preview was removed.' })
  @ApiResponse({ status: 409, description: 'A valid phone from the preview is now registered in the event (IMPORT_PREVIEW_STALE). Preview the workbook again.' })
  @ApiResponse({ status: 410, description: 'Preview expired. Upload the workbook again.' })
  confirmImportExcel(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('previewId', ParseUUIDPipe) previewId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.guestsService.confirmGuestImport(eventId, user.sub, previewId);
  }

  @Get('export-excel')
  @BypassTransform()
  @ApiOperation({
    summary: 'Export event guests and custom RSVP answers to Excel',
    description:
      'Event host or administrator only. Downloads one row per guest, preserving existing guest columns and appending one column per active RSVP question and each archived question with saved answers. Archived columns are marked, and unanswered cells are blank.',
  })
  @ApiParam({ name: 'eventId', format: 'uuid', description: 'Event to export.' })
  @ApiResponse({
    status: 200,
    description: 'Downloadable .xlsx workbook. This is binary content outside the JSON response envelope.',
    headers: {
      'Content-Disposition': { schema: { type: 'string', example: 'attachment; filename="guests-550e8400-e29b-41d4-a716-446655440000.xlsx"' } },
      'Cache-Control': { schema: { type: 'string', example: 'no-store' } },
      'Access-Control-Expose-Headers': { schema: { type: 'string', example: 'Content-Disposition' } },
    },
    content: {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid event ID.' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Event management access or REPORT_EXPORTS is required (PLAN_FEATURE_REQUIRED).' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  async exportExcel(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Res() reply: FastifyReply,
  ) {
    const buffer = await this.guestsService.exportGuestsToExcel(
      eventId,
      user.sub,
      user.role,
    );

    reply
      .status(HttpStatus.OK)
      .header('Cache-Control', 'no-store')
      .header('Access-Control-Expose-Headers', 'Content-Disposition')
      .header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      .header(
        'Content-Disposition',
        `attachment; filename="guests-${eventId}.xlsx"`,
      )
      .send(buffer);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List event guests with pagination and filters',
    description:
      'Delegated access requires GUESTS_READ or RSVP_READ, including write permissions that imply read. RSVP-only coordinators can search by name. Guest contact numbers require GUESTS_READ, and stored notes require both read scopes. The host and administrators receive the invitation tokens and QR hashes.',
  })
  @ApiResponse({ status: 200, description: 'Paginated list of guests' })
  @ApiResponse({ status: 403, description: 'A guest or RSVP read permission is required (COORDINATOR_PERMISSION_REQUIRED).' })
  async getGuests(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryGuestsDto,
  ) {
    return this.guestsService.getGuests(eventId, user.sub, query, user.role);
  }

  @Get('follow-up')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({
    summary: 'Get the host follow-up lists and counts',
    description: 'Read-only view for the event owner or administrator. Includes pending guests whose invitation has not been queued, guests with problem dispatches who have not declined, pending RSVPs, and confirmed guests without a table when any tables exist. A guest may appear in multiple groups. Search and filters affect lists and group totals; the event-wide counts stay unchanged.',
  })
  @ApiGuestResult(200, GuestFollowUpDto)
  @ApiResponse({ status: 400, description: 'Invalid event ID, category, filter, or pagination.' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Only the event owner or an administrator can read follow-ups.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  getFollowUp(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryGuestFollowUpDto,
  ) {
    return this.followUps.get(eventId, user.sub, user.role, query);
  }

  @Get('attendance-summary')
  @ApiExtraModels(AttendanceSummaryDto)
  @ApiParam({ name: 'eventId', format: 'uuid', description: 'Event ID the caller manages or has guest or RSVP read access to.' })
  @ApiOperation({
    summary: 'Get RSVP and reception attendance totals',
    description: 'Returns guest counts for the host, administrator or coordinator with guest or RSVP read permission. `notArrived` is accepted minus checked-in guests.',
  })
  @ApiResponse({
    status: 200,
    description: 'Current event attendance totals in the standard API response envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Operation completed successfully' },
        data: { $ref: getSchemaPath(AttendanceSummaryDto) },
        timestamp: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'A guest or RSVP read permission is required (COORDINATOR_PERMISSION_REQUIRED).' })
  @ApiResponse({ status: 404, description: 'Event does not exist.' })
  async getAttendanceSummary(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.guestsService.getAttendanceSummary(eventId, user.sub, user.role);
  }

  @Patch(':guestId')
  @ApiExtraModels(UpdatedGuestDto)
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiParam({ name: 'guestId', format: 'uuid' })
  @ApiOperation({
    summary: 'Update guest details and companion counts',
    description: 'Delegated access requires GUESTS_WRITE. Coordinators also need RSVP_WRITE to edit confirmed companions or stored notes. Omitted fields keep their values. The host and administrators receive the invitation token and QR hash.',
  })
  @ApiResponse({
    status: 200,
    description: 'Updated guest in the standard API response envelope.',
    schema: {
      type: 'object',
      required: ['success', 'statusCode', 'message', 'data', 'timestamp'],
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Operation completed successfully' },
        data: { $ref: getSchemaPath(UpdatedGuestDto) },
        timestamp: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid fields, companion counts or table capacity.' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Required guest or RSVP permissions are missing (COORDINATOR_PERMISSION_REQUIRED).' })
  @ApiResponse({ status: 404, description: 'Event or guest not found in this event.' })
  @ApiResponse({ status: 409, description: 'A concurrent edit conflicted. Reload and retry.' })
  async updateGuest(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateGuestDto,
  ) {
    return this.guestsService.updateGuest(eventId, guestId, user.sub, dto, user.role);
  }

  @Delete(':guestId')
  @ApiOperation({ summary: 'Delete an event guest', description: 'Removes the guest and their associated answers. Delegated deletion requires the separate GUESTS_DELETE permission.' })
  @ApiResponse({ status: 200, description: 'Guest successfully deleted' })
  @ApiResponse({ status: 403, description: 'GUESTS_DELETE permission required (COORDINATOR_PERMISSION_REQUIRED).' })
  async deleteGuest(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.guestsService.deleteGuest(eventId, guestId, user.sub, user.role);
  }

  @Get(':guestId/pass-pdf')
  @BypassTransform()
  @ApiOperation({
    summary: 'Download VIP Guest Pass PDF',
    description:
      'Generates and streams a personalized single-page VIP entry pass PDF with embedded QR Code.',
  })
  @ApiResponse({ status: 200, description: 'Binary PDF file stream' })
  async getGuestPassPdf(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
    @CurrentUser() user: JwtPayload,
    @Res() reply: FastifyReply,
  ) {
    const buffer = await this.guestsService.generateGuestPassPdf(
      eventId,
      guestId,
      user.sub,
      user.role,
    );

    reply
      .status(HttpStatus.OK)
      .header('Content-Type', 'application/pdf')
      .header(
        'Content-Disposition',
        `attachment; filename="pass-${guestId}.pdf"`,
      )
      .send(buffer);
  }
}
