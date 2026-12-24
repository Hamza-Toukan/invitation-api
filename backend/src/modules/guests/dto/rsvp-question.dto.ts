import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GuestStatus, RsvpQuestionType } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class CreateRsvpQuestionDto {
  @ApiProperty({ example: 'Which meal would you prefer?', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  label: string;

  @ApiProperty({ enum: RsvpQuestionType, example: RsvpQuestionType.SINGLE_CHOICE })
  @IsEnum(RsvpQuestionType)
  type: RsvpQuestionType;

  @ApiPropertyOptional({ default: false, description: 'Required when the guest accepts the invitation.' })
  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['Vegetarian', 'Chicken'], description: 'Two to 20 unique options for SINGLE_CHOICE. Omit for TEXT and YES_NO.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  options?: string[];
}

export class RsvpQuestionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Which meal would you prefer?' }) label: string;
  @ApiProperty({ enum: RsvpQuestionType }) type: RsvpQuestionType;
  @ApiProperty({ example: true }) required: boolean;
  @ApiProperty({ type: [String], example: ['Vegetarian', 'Chicken'] }) options: string[];
}

export class ManagedRsvpQuestionDto extends RsvpQuestionDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'UTC archival time. Archived questions are hidden from guests.' })
  archivedAt: Date | null;
}

export class RsvpAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  questionId: string;

  @ApiProperty({ maxLength: 500, example: 'Vegetarian', description: 'Nonblank text, an exact configured option, or the string yes/no for YES_NO.' })
  @IsString()
  @MaxLength(500)
  value: string;
}

export class RsvpAnswersQueryDto {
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
}

class RsvpAnswerDetailDto extends RsvpAnswerDto {
  @ApiProperty({ type: ManagedRsvpQuestionDto }) question: ManagedRsvpQuestionDto;
}

class GuestRsvpAnswersDto {
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty({ example: 'Sara Ahmad' }) guestName: string;
  @ApiProperty({ enum: GuestStatus }) status: GuestStatus;
  @ApiProperty({ type: [RsvpAnswerDetailDto] }) answers: RsvpAnswerDetailDto[];
}

export class RsvpAnswersPageDto {
  @ApiProperty({ type: [GuestRsvpAnswersDto] }) guests: GuestRsvpAnswersDto[];
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 50 }) limit: number;
  @ApiProperty({ example: false }) hasMore: boolean;
}

class RsvpOptionCountDto {
  @ApiProperty({ example: 'Vegetarian' }) value: string;
  @ApiProperty({ type: 'integer', minimum: 0, example: 7, description: 'Number of guests who chose this option.' })
  count: number;
}

class RsvpUnansweredGuestDto {
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty({ example: 'Sara Ahmad' }) guestName: string;
  @ApiProperty({ enum: GuestStatus, description: 'Current attendance decision. A declined guest can have no saved answer.' })
  status: GuestStatus;
}

export class RsvpQuestionSummaryDto {
  @ApiProperty({ type: ManagedRsvpQuestionDto }) question: ManagedRsvpQuestionDto;
  @ApiProperty({ type: 'integer', minimum: 0, example: 20 }) totalGuests: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 12 }) answeredCount: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 8 }) unansweredCount: number;
  @ApiProperty({ type: [RsvpOptionCountDto], description: 'Includes unused configured choices and yes/no options with zero counts. Empty for text questions.' })
  optionCounts: RsvpOptionCountDto[];
  @ApiProperty({ type: [RsvpUnansweredGuestDto], description: 'One page of guests with no stored answer to this question, ordered by name with guest ID as a tie-breaker.' })
  unansweredGuests: RsvpUnansweredGuestDto[];
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 50 }) limit: number;
  @ApiProperty({ example: false }) hasMore: boolean;
}
