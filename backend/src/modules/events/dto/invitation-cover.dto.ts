import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class CoverRevisionDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0, description: 'Current cover revision. Use 0 for an invitation without a saved cover.' })
  @IsInt()
  @Min(0)
  expectedRevision: number;
}

export class InvitationCoverDto {
  @ApiProperty({ example: 1 }) revision: number;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) draftUrl: string | null;
  @ApiProperty({ type: Number, nullable: true }) publishedRevision: number | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) publishedUrl: string | null;
}
