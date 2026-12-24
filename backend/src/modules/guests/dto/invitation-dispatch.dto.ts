import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InvitationDispatchStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class QueueInvitationsDto {
  @ApiPropertyOptional({ type: [String], description: 'Selected guest UUIDs. Omit to queue every eligible guest in this event. An empty array is invalid.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  guestIds?: string[];
}

export class InvitationDispatchQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 10000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page = 1;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;

  @ApiPropertyOptional({ enum: InvitationDispatchStatus, description: 'Optional filter for the dispatch list. Aggregate counts are unchanged.' })
  @IsOptional()
  @IsEnum(InvitationDispatchStatus)
  status?: InvitationDispatchStatus;
}

class EligibleInvitationGuestDto {
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty({ example: 'Sara Ahmad' }) guestName: string;
  @ApiProperty({ example: '+962791234567' }) phoneNumber: string;
}

export class InvitationPreviewDto {
  @ApiProperty({ type: [EligibleInvitationGuestDto] }) eligibleGuests: EligibleInvitationGuestDto[];
  @ApiProperty({ example: 15 }) alreadyQueuedOrAttempted: number;
  @ApiProperty({ example: 2, description: 'Declined guests, guests without a valid number, or guests otherwise ineligible and not queued.' }) ineligible: number;
  @ApiProperty({ example: true }) sendingConfigured: boolean;
}

export class QueueInvitationsResultDto {
  @ApiProperty({ example: 20, description: 'New rows queued, never an indication of delivery.' }) queued: number;
  @ApiProperty({ example: 15 }) alreadyQueuedOrAttempted: number;
  @ApiProperty({ example: 2 }) ineligible: number;
}

export class RetryInvitationDto {
  @ApiProperty({ format: 'uuid', description: 'Current failed attemptId from the dispatch status. The same attempt can only be retried once.' })
  @IsUUID()
  attemptId: string;
}

export class RetryInvitationResultDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid', description: 'New attempt ID used by the notification gateway.' }) attemptId: string;
  @ApiProperty({ enum: ['QUEUED'] }) status: 'QUEUED';
}

class InvitationDispatchCountsDto {
  @ApiProperty({ example: 10 }) QUEUED: number;
  @ApiProperty({ example: 1 }) SENDING: number;
  @ApiProperty({ example: 5, description: 'Provider accepted the request.' }) SENT: number;
  @ApiProperty({ example: 5, description: 'Delivery confirmed by gateway callback.' }) DELIVERED: number;
  @ApiProperty({ example: 4, description: 'Read confirmed by gateway callback.' }) READ: number;
  @ApiProperty({ example: 1 }) FAILED: number;
  @ApiProperty({ example: 0, description: 'Uncertain result. Never automatically retried.' }) UNKNOWN: number;
  @ApiProperty({ example: 0 }) SKIPPED: number;
}

class PriorInvitationAttemptDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, format: 'date-time' }) queuedAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) failedAt: Date;
  @ApiProperty({ type: String, nullable: true }) messageId: string | null;
  @ApiProperty({ type: String, nullable: true }) error: string | null;
}

class InvitationDispatchDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) attemptId: string;
  @ApiProperty({ description: 'Whether the current attempt is a confirmed failure. The retry endpoint also checks the event and the guest’s current number and RSVP status.' })
  retryable: boolean;
  @ApiProperty({ type: [PriorInvitationAttemptDto], description: 'Latest 10 archived failed attempts, newest first.' })
  priorAttempts: PriorInvitationAttemptDto[];
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty({ example: 'Sara Ahmad' }) guestName: string;
  @ApiProperty({ enum: InvitationDispatchStatus }) status: InvitationDispatchStatus;
  @ApiProperty({ type: String, format: 'date-time' }) queuedAt: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) claimedAt: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
  @ApiProperty({ type: String, nullable: true }) messageId: string | null;
  @ApiProperty({ type: String, nullable: true }) error: string | null;
}

export class InvitationDispatchStatusDto {
  @ApiProperty({ type: InvitationDispatchCountsDto }) counts: InvitationDispatchCountsDto;
  @ApiProperty({ type: [InvitationDispatchDto] }) dispatches: InvitationDispatchDto[];
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 50 }) limit: number;
  @ApiProperty({ example: 26, description: 'Total rows matching the requested filter.' }) total: number;
  @ApiProperty({ example: false }) hasMore: boolean;
}

const CALLBACK_STATUSES = ['SENT', 'DELIVERED', 'READ', 'FAILED'] as const;
export class InvitationDeliveryCallbackDto {
  @ApiProperty({ format: 'uuid', description: 'Attempt ID supplied in the outbound gateway request as dispatchId.' })
  @IsUUID()
  dispatchId: string;

  @ApiProperty({ enum: CALLBACK_STATUSES })
  @IsIn(CALLBACK_STATUSES)
  status: typeof CALLBACK_STATUSES[number];

  @ApiPropertyOptional({ example: 'wamid.example' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  messageId?: string;
}
