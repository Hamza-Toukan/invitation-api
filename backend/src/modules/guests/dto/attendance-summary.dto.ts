import { ApiProperty } from '@nestjs/swagger';

export class AttendanceSummaryDto {
  @ApiProperty({ example: 120, description: 'Number of invited guest records.' })
  total: number;

  @ApiProperty({ example: 75, description: 'Guests who accepted the invitation, including checked-in guests.' })
  accepted: number;

  @ApiProperty({ example: 15, description: 'Guests who declined.' })
  declined: number;

  @ApiProperty({ example: 30, description: 'Guests who have not submitted an RSVP.' })
  pending: number;

  @ApiProperty({ example: 42, description: 'Guest records checked in at reception.' })
  checkedIn: number;

  @ApiProperty({ example: 33, description: 'Accepted guests who have not checked in yet.' })
  notArrived: number;
}
