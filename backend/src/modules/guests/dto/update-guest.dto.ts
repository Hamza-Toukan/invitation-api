import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GuestStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, Min, ValidateIf } from 'class-validator';

export class UpdateGuestDto {
  @ApiPropertyOptional({ example: 'أحمد التميمي' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => typeof obj[key] === 'string' ? obj[key].trim() : obj[key])
  @IsString()
  @IsNotEmpty()
  guestName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '0791234567', description: 'Jordanian mobile or international number with country code. Send null to clear it.' })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  phoneNumber?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 20, example: 3 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj[key])
  @IsInt()
  @Min(0)
  @Max(20)
  companionsAllowed?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 20, example: 2, description: 'Positive counts require an accepted RSVP. Cannot exceed the allowed count or table capacity.' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ obj, key }) => obj[key])
  @IsInt()
  @Min(0)
  @Max(20)
  companionsConfirmed?: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Needs accessible seating', description: 'Send null to clear the note.' })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  notes?: string | null;
}

export class UpdatedGuestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) event_id: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) table_id: string | null;
  @ApiProperty({ example: 'أحمد التميمي' }) guest_name: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: '+962791234567' }) phone_number?: string | null;
  @ApiPropertyOptional({ example: 'inv_1234567890abcdef', description: 'Only returned to the event host or administrator.' }) invitation_token?: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Only returned to the event host or administrator.' }) qr_code_hash?: string | null;
  @ApiProperty({ enum: GuestStatus }) status: GuestStatus;
  @ApiProperty({ example: 3 }) companions_allowed: number;
  @ApiProperty({ example: 2 }) companions_confirmed: number;
  @ApiProperty({ example: false }) checked_in: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) checked_in_at: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true }) notes?: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}
