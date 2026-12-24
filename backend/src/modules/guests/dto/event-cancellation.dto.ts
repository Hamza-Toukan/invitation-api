import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EventStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { EventUpdateRecipientDto } from './event-update.dto';

export class PreviewEventCancellationDto {
  @ApiPropertyOptional({ default: true, description: 'Queue a WhatsApp notice for confirmed and pending guests when the host confirms.' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj[key])
  @IsBoolean()
  notifyGuests = true;

  @ApiPropertyOptional({ maxLength: 400, description: 'Optional public note appended to the cancellation message.' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

export class ConfirmEventCancellationDto {
  @ApiProperty({ format: 'uuid', description: 'ID of the latest cancellation preview.' })
  @IsUUID()
  previewId: string;
}

export class EventCancellationPreviewDto {
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ format: 'uuid' }) previewId: string;
  @ApiProperty({ format: 'date-time', type: String }) expiresAt: Date;
  @ApiProperty() message: string;
  @ApiProperty() notifyGuests: boolean;
  @ApiProperty({ description: 'The event has the MESSAGING capability.' }) canNotify: boolean;
  @ApiProperty() sendingConfigured: boolean;
  @ApiProperty({ description: 'The preview can be confirmed with the selected delivery option.' }) canConfirm: boolean;
  @ApiProperty({ type: [EventUpdateRecipientDto] }) recipients: EventUpdateRecipientDto[];
  @ApiProperty() duplicatePhones: number;
  @ApiProperty() invalidPhones: number;
}

export class EventCancellationResultDto {
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ format: 'uuid', description: 'ID for WhatsApp delivery history, including cancellations with no recipients.' }) changeId: string;
  @ApiProperty({ enum: [EventStatus.CANCELLED] }) status: 'CANCELLED';
  @ApiProperty({ format: 'date-time', type: String }) cancelledAt: Date;
  @ApiProperty() stoppedReminders: number;
  @ApiProperty() queued: number;
}
