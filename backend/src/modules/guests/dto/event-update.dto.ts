import { ApiProperty, PickType } from '@nestjs/swagger';
import { EventUpdateAudience, EventUpdateKind, InvitationDispatchStatus } from '@prisma/client';
import { IsEnum, IsUUID } from 'class-validator';
import { InvitationDispatchQueryDto } from './invitation-dispatch.dto';

export class EventUpdateListQueryDto extends PickType(InvitationDispatchQueryDto, ['page', 'limit'] as const) {}

export class PreviewEventUpdateDto {
  @ApiProperty({ enum: EventUpdateAudience, description: 'ACCEPTED selects confirmed guests. NON_DECLINED also includes guests awaiting RSVP.' })
  @IsEnum(EventUpdateAudience)
  audience: EventUpdateAudience;
}

export class ConfirmEventUpdateDto {
  @ApiProperty({ format: 'uuid', description: 'Recipient preview ID. Only the most recent preview of this change can be confirmed.' })
  @IsUUID()
  previewId: string;
}

class EventUpdateChangeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: EventUpdateKind }) kind: EventUpdateKind;
  @ApiProperty({ type: String, nullable: true }) notice: string | null;
  @ApiProperty() revision: number;
  @ApiProperty() eventTitle: string;
  @ApiProperty({ type: String, format: 'date-time' }) eventDate: Date;
  @ApiProperty({ type: String, nullable: true }) locationName: string | null;
  @ApiProperty({ type: String, nullable: true }) locationUrl: string | null;
  @ApiProperty() dateChanged: boolean;
  @ApiProperty() locationChanged: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ enum: EventUpdateAudience, nullable: true }) audience: EventUpdateAudience | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) confirmedAt: Date | null;
  @ApiProperty() queuedCount: number;
  @ApiProperty() isCurrent: boolean;
}

class EventUpdatePageDto {
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
  @ApiProperty() hasMore: boolean;
}

export class EventUpdateListDto extends EventUpdatePageDto {
  @ApiProperty({ type: [EventUpdateChangeDto] }) changes: EventUpdateChangeDto[];
}

export class EventUpdateRecipientDto {
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty() guestName: string;
  @ApiProperty({ example: '+962791234567' }) phoneNumber: string;
}

export class EventUpdatePreviewDto {
  @ApiProperty({ format: 'uuid' }) changeId: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Null when no recipients qualify.' }) previewId: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiresAt: Date | null;
  @ApiProperty({ enum: EventUpdateAudience }) audience: EventUpdateAudience;
  @ApiProperty({ type: [EventUpdateRecipientDto] }) recipients: EventUpdateRecipientDto[];
  @ApiProperty() invalidPhones: number;
  @ApiProperty() duplicatePhones: number;
  @ApiProperty({ description: 'Text passed as the updateText parameter to the configured WhatsApp template. Times are in UTC.' }) updateText: string;
  @ApiProperty() sendingConfigured: boolean;
}

export class EventUpdateConfirmedDto {
  @ApiProperty({ format: 'uuid' }) changeId: string;
  @ApiProperty({ type: String, format: 'date-time' }) confirmedAt: Date;
  @ApiProperty({ description: 'Number queued for sending. This is not a delivery confirmation.' }) queued: number;
}

class EventUpdateDeliveryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty() guestName: string;
  @ApiProperty({ enum: InvitationDispatchStatus }) status: InvitationDispatchStatus;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
  @ApiProperty({ type: String, nullable: true }) error: string | null;
  @ApiProperty({ type: String, nullable: true }) messageId: string | null;
}

export class EventUpdateStatusDto extends EventUpdatePageDto {
  @ApiProperty({ type: EventUpdateChangeDto }) change: EventUpdateChangeDto;
  @ApiProperty({
    type: 'object', additionalProperties: { type: 'integer' },
    example: { QUEUED: 0, SENDING: 0, SENT: 0, DELIVERED: 10, READ: 2, FAILED: 1, UNKNOWN: 0, SKIPPED: 0 },
  })
  counts: Record<InvitationDispatchStatus, number>;

  @ApiProperty({ type: [EventUpdateDeliveryDto] }) deliveries: EventUpdateDeliveryDto[];
}
