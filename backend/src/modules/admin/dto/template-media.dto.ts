import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateMediaKind } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateIf } from 'class-validator';

export class UploadTemplateMediaDto {
  @ApiProperty({ enum: TemplateMediaKind })
  @IsEnum(TemplateMediaKind)
  kind: TemplateMediaKind;

  @ApiProperty({ example: 'Royal wedding cover', maxLength: 120 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 120)
  label: string;
}

export class ListTemplateMediaDto {
  @ApiPropertyOptional({ enum: TemplateMediaKind })
  @IsOptional()
  @IsEnum(TemplateMediaKind)
  kind?: TemplateMediaKind;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 100000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 30;
}

export class UpdateTemplateMediaDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'TEMPLATE_IMAGE ID. Null restores the previous catalog image.' })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  previewAssetId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'COVER_IMAGE ID. Null clears the template cover.' })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  coverAssetId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'MUSIC ID. Null clears the template soundtrack.' })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  musicAssetId?: string | null;
}

export class TemplateMediaAssetDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: TemplateMediaKind }) kind: TemplateMediaKind;
  @ApiProperty() label: string;
  @ApiProperty() mimeType: string;
  @ApiProperty() sizeBytes: number;
  @ApiProperty({ format: 'uri' }) url: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}

export class TemplateMediaPageDto {
  @ApiProperty({ type: [TemplateMediaAssetDto] }) items: TemplateMediaAssetDto[];
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
  @ApiProperty() hasMore: boolean;
}

export class TemplateMediaLinksDto {
  @ApiProperty({ format: 'uuid' }) templateId: string;
  @ApiProperty({ type: TemplateMediaAssetDto, nullable: true }) previewAsset: TemplateMediaAssetDto | null;
  @ApiProperty({ type: TemplateMediaAssetDto, nullable: true }) coverAsset: TemplateMediaAssetDto | null;
  @ApiProperty({ type: TemplateMediaAssetDto, nullable: true }) musicAsset: TemplateMediaAssetDto | null;
}
