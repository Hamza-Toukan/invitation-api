import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GuestStatus, InvitationDispatchStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export enum GuestFollowUpCategory {
  INVITATION_FOLLOW_UP = 'INVITATION_FOLLOW_UP',
  AWAITING_RSVP = 'AWAITING_RSVP',
  UNASSIGNED_TABLE = 'UNASSIGNED_TABLE',
}

export enum InvitationFollowUpReason {
  NOT_QUEUED = 'NOT_QUEUED',
  INVALID_OR_MISSING_PHONE = 'INVALID_OR_MISSING_PHONE',
  FAILED = 'FAILED',
  UNKNOWN = 'UNKNOWN',
  SKIPPED = 'SKIPPED',
}

const dispatchFilters = ['NOT_QUEUED', ...Object.values(InvitationDispatchStatus)] as const;

export class QueryGuestFollowUpDto {
  @ApiPropertyOptional({ enum: GuestFollowUpCategory, description: 'Select one group. When omitted, a page is returned for each group.' })
  @IsOptional()
  @IsEnum(GuestFollowUpCategory)
  category?: GuestFollowUpCategory;

  @ApiPropertyOptional({ description: 'Search by guest name or phone number.', maxLength: 100 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: GuestStatus, description: 'Filter lists by RSVP status.' })
  @IsOptional()
  @IsEnum(GuestStatus)
  rsvpStatus?: GuestStatus;

  @ApiPropertyOptional({ enum: dispatchFilters, description: 'Filter lists by WhatsApp dispatch status. NOT_QUEUED means there is no dispatch record.' })
  @IsOptional()
  @IsIn(dispatchFilters)
  dispatchStatus?: typeof dispatchFilters[number];

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 100000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

class GuestFollowUpDispatchDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) attemptId: string;
  @ApiProperty({ enum: InvitationDispatchStatus }) status: InvitationDispatchStatus;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
  @ApiProperty({ description: 'The current confirmed failed attempt can be retried via the existing dispatch endpoint.' })
  retryable: boolean;
}

class FollowUpGuestDto {
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty() guestName: string;
  @ApiProperty({ type: String, nullable: true }) phoneNumber: string | null;
  @ApiProperty({ enum: GuestStatus }) rsvpStatus: GuestStatus;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) tableId: string | null;
  @ApiProperty({ example: 3, description: 'One seat for the guest plus confirmed companions.' }) seatsNeeded: number;
  @ApiProperty({ enum: InvitationFollowUpReason, isArray: true }) invitationReasons: InvitationFollowUpReason[];
  @ApiProperty({ type: GuestFollowUpDispatchDto, nullable: true }) dispatch: GuestFollowUpDispatchDto | null;
}

class GuestFollowUpGroupDto {
  @ApiProperty({ enum: GuestFollowUpCategory }) category: GuestFollowUpCategory;
  @ApiProperty({ type: [FollowUpGuestDto] }) guests: FollowUpGuestDto[];
  @ApiProperty({ description: 'Guest count in this group after applying the filters.' }) total: number;
  @ApiProperty() hasMore: boolean;
}

class GuestFollowUpCountsDto {
  @ApiProperty() invitationFollowUp: number;
  @ApiProperty() awaitingRsvp: number;
  @ApiProperty() unassignedTables: number;
}

export class GuestFollowUpDto {
  @ApiProperty({ type: GuestFollowUpCountsDto, description: 'Event-wide group totals before searching, filtering, or paging.' })
  counts: GuestFollowUpCountsDto;
  @ApiProperty({ type: [GuestFollowUpGroupDto] }) groups: GuestFollowUpGroupDto[];
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty({ description: 'At least one table exists. Otherwise the unassigned-table group is empty.' }) tableSeatingInUse: boolean;
  @ApiProperty({ description: 'The event is open for WhatsApp invitation sending, the plan includes messaging, and delivery is configured.' })
  whatsappSendingAvailable: boolean;
}
