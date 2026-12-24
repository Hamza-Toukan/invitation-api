import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsInt, IsUUID, Min } from 'class-validator';

export class GalleryRevisionDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0, description: 'Current gallery revision returned by the gallery endpoint.' })
  @IsInt()
  @Min(0)
  expectedRevision: number;
}

export class ReorderInvitationGalleryDto extends GalleryRevisionDto {
  @ApiProperty({ type: 'array', items: { type: 'string', format: 'uuid' }, description: 'Every draft image ID exactly once, in display order.' })
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  imageIds: string[];
}

export class GalleryImageDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uri' }) imageUrl: string;
  @ApiProperty({ example: 0 }) order: number;
}

export class InvitationGalleryDto {
  @ApiProperty({ example: 1 }) revision: number;
  @ApiProperty({ type: Number, nullable: true }) publishedRevision: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 15, description: 'Maximum draft images. Zero means disabled, null means legacy access without a limit.' })
  limit: number | null;
  @ApiProperty({ type: [GalleryImageDto] }) draft: GalleryImageDto[];
  @ApiProperty({ type: [GalleryImageDto] }) published: GalleryImageDto[];
}

export class GalleryRevisionResultDto {
  @ApiProperty({ example: 1 }) revision: number;
  @ApiProperty({ type: [GalleryImageDto] }) images: GalleryImageDto[];
}
