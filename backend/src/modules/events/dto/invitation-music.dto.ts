import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Min, ValidateIf } from 'class-validator';

export class MusicRevisionDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0, description: 'Current music revision. Use 0 before the first save.' })
  @IsInt()
  @Min(0)
  expectedRevision: number;
}

export class SelectInvitationMusicDto extends MusicRevisionDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Track ID from the active audio library, or null for no music.' })
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  trackId: string | null;
}

export class InvitationMusicDto {
  @ApiProperty({ example: 1 }) revision: number;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) draftUrl: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Library track for the draft, when selected.' })
  draftTrackId: string | null;
  @ApiProperty({ type: Number, nullable: true }) publishedRevision: number | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) publishedUrl: string | null;
}
