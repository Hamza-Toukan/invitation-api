import { ApiProperty } from '@nestjs/swagger';
import { NotificationChannel, RsvpReminderKind, RsvpReminderStatus } from '@prisma/client';
import { IsEnum, IsISO8601, Matches, ValidateIf } from 'class-validator';

export class SetRsvpDeadlineDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true, example: '2027-04-20T15:00:00+03:00', description: 'Future date and time with an explicit timezone. Send null to remove the deadline.' })
  @ValidateIf((_, value) => value !== null)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  deadline: string | null;
}

export class RsvpDeadlineDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true, example: '2027-04-20T12:00:00.000Z' })
  deadline: string | null;
}

export class ScheduleRsvpReminderDto {
  @ApiProperty({ format: 'date-time', example: '2027-04-20T15:00:00+03:00', description: 'Future date and time with an explicit timezone. Must precede the event and its expiry.' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  sendAt: string;

  @ApiProperty({ enum: NotificationChannel, example: NotificationChannel.SMS })
  @IsEnum(NotificationChannel)
  channel: NotificationChannel;
}

export class RsvpReminderCountsDto {
  @ApiProperty({ example: 0, description: 'Attempts currently in progress.' }) SENDING: number;
  @ApiProperty({ example: 12, description: 'Accepted by the provider. Delivery is not confirmed.' }) SENT: number;
  @ApiProperty({ example: 1, description: 'Rejected by the provider.' }) FAILED: number;
  @ApiProperty({ example: 0, description: 'Outcome unknown after an interrupted request or worker. These attempts are never automatically retried.' }) UNKNOWN: number;
  @ApiProperty({ example: 2, description: 'Guest no longer eligible or has an invalid phone number.' }) SKIPPED: number;
}

export class RsvpReminderDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Question ID for QUESTION reminders; null for general event reminders.' }) questionId: string | null;
  @ApiProperty({ enum: RsvpReminderKind, description: 'RSVP targets pending guests. PRE_EVENT targets confirmed guests. QUESTION targets pending or confirmed guests who have not answered the specified question.' }) kind: RsvpReminderKind;
  @ApiProperty({ format: 'date-time', example: '2027-04-20T12:00:00.000Z' }) sendAt: string;
  @ApiProperty({ enum: NotificationChannel }) channel: NotificationChannel;
  @ApiProperty({ enum: RsvpReminderStatus, description: 'FINISHED means processing completed. SKIPPED means the event or reply window closed, or the question was archived. CANCELLED means the host cancelled the event and stopped the reminder.' }) status: RsvpReminderStatus;
  @ApiProperty({ type: RsvpReminderCountsDto }) attempts: RsvpReminderCountsDto;
}
