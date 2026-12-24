import { applyDecorators, type Type as NestType } from '@nestjs/common';
import { ApiExtraModels, ApiProperty, ApiPropertyOptional, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export function ApiReceptionResult(status: number, model: NestType<unknown>, isArray = false) {
  const item = { $ref: getSchemaPath(model) };
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status, description: 'Result in the standard API response envelope.',
      schema: {
        type: 'object',
        required: ['success', 'statusCode', 'message', 'data', 'timestamp'],
        properties: {
          success: { type: 'boolean', example: true },
          statusCode: { type: 'integer', example: status },
          message: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          data: isArray ? { type: 'array', items: item } : item,
        },
      },
    }),
  );
}

export class AddReceptionMemberDto {
  @ApiProperty({ example: '+962791234567', description: 'Phone number of an existing account. Jordanian local numbers are accepted.' })
  @IsString()
  @MinLength(8)
  @MaxLength(40)
  phoneNumber: string;
}

class ReceptionMemberAccountDto {
  @ApiProperty({ type: String, nullable: true, example: 'Sara Ahmad' }) name: string | null;
  @ApiProperty({ example: '+962791234567' }) phone_number: string;
}

export class ReceptionMemberDto {
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty({ type: String, format: 'date-time' }) addedAt: Date;
  @ApiProperty({ type: ReceptionMemberAccountDto }) user: ReceptionMemberAccountDto;
}

export class ReceptionEventDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Wedding reception' }) event_title: string;
  @ApiProperty({ type: String, format: 'date-time' }) event_date: Date;
}

export class ReceptionLogQueryDto {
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

export class ReceptionLogEntryDto {
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ format: 'uuid' }) guestId: string;
  @ApiProperty({ example: 'Omar Salem' }) guestName: string;
  @ApiProperty({ format: 'uuid', description: 'Authenticated operator who recorded the first arrival.' }) actorId: string;
  @ApiProperty({ type: String, nullable: true, description: 'Operator name at check-in, if set.' }) actorName: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) checkedInAt: Date;
}

class CheckedInGuestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Omar Salem' }) name: string;
  @ApiProperty({ example: 2 }) companionsConfirmed: number;
  @ApiProperty({ type: String, nullable: true, example: 'A-1' }) table: string | null;
}

export class CheckInResultDto {
  @ApiProperty({ example: false, description: 'True when the first check-in already exists.' }) alreadyCheckedIn: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Time of the first check-in, if recorded.' }) checkedInAt: Date | null;
  @ApiProperty({ type: CheckedInGuestDto }) guest: CheckedInGuestDto;
  @ApiProperty({ example: 'Guest successfully checked in at reception desk' }) message: string;
}
