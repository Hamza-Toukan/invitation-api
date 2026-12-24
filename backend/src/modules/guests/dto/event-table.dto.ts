import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsInt, IsString, IsUUID, MaxLength, Min, ValidateIf } from 'class-validator';

export class CreateEventTableDto {
  @ApiProperty({ example: 'A-1', description: 'Unique table name within this event.' })
  @IsString()
  @MaxLength(80)
  name: string;

  @ApiProperty({ example: 10, minimum: 1, description: 'Maximum seats, including guests and their confirmed companions.' })
  @IsInt()
  @Min(1)
  capacity: number;
}

export class AssignGuestTableDto {
  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440000', nullable: true, description: 'Table ID in the same event. Use null to remove the assignment.' })
  @IsDefined()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  tableId: string | null;
}

export class EventTableDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) event_id: string;
  @ApiProperty({ example: 'A-1' }) name: string;
  @ApiProperty({ example: 10 }) capacity: number;
  @ApiProperty({ example: 7, description: 'Seats in use: each assigned guest plus confirmed companions.' }) occupiedSeats: number;
  @ApiProperty({ example: 3 }) availableSeats: number;
}
