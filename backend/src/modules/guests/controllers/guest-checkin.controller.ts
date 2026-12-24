import { Controller, Post, Param, Body, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { GuestsService } from '../services/guests.service';
import { CheckInDto } from '../dto';
import { ApiReceptionResult, CheckInResultDto } from '../dto/reception.dto';

@ApiTags('Reception Check-in')
@ApiBearerAuth('JWT-auth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('events/:eventId/check-in')
export class GuestCheckinController {
  constructor(private readonly guestsService: GuestsService) {}

  @Post()
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({
    summary: 'Check in a guest at reception via QR Code hash',
    description:
      'Requires RECEPTION (403 PLAN_FEATURE_REQUIRED). Available to the event reception team, host and administrators. The first valid scan records the check-in time and operator. Repeated scans return the original time and do not add another log entry.',
  })
  @ApiReceptionResult(201, CheckInResultDto)
  @ApiResponse({ status: 400, description: 'Invalid input or the guest declined the invitation.' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Reception access is required for this event.' })
  @ApiResponse({ status: 404, description: 'Event not found or QR does not belong to a guest in this event.' })
  @ApiResponse({ status: 409, description: 'The event was cancelled.' })
  async checkIn(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: JwtPayload,
    @CurrentUser('name') actorName: string | null,
    @Body() dto: CheckInDto,
  ) {
    return this.guestsService.checkInGuest(
      eventId,
      dto.qrCodeHash,
      user.sub,
      user.role,
      actorName,
    );
  }
}
