import { ApiProperty } from '@nestjs/swagger';
import { TemplateCategory } from '@prisma/client';
import { InvitationDesignSnapshotDto } from './invitation-design.dto';

export class InvitationPreviewLinkDto {
  @ApiProperty({ example: 'pv_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', description: 'Opaque secret for opening the preview. Creating a new link replaces the previous one.' })
  token: string;

  @ApiProperty({ example: '/api/v1/invitation-previews/pv_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', description: 'Path on the API origin that returns the read-only preview JSON. A web client can use the token in its own preview page.' })
  previewPath: string;

  @ApiProperty({ type: String, format: 'date-time', description: 'UTC expiry. Every newly issued link is valid for up to 48 hours.' })
  expiresAt: Date;
}

class PreviewTemplateDto {
  @ApiProperty({ example: 'classic-royal-wedding' }) slug: string;
  @ApiProperty({ enum: TemplateCategory }) category: TemplateCategory;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true }) config: unknown;
}

class PreviewImageDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uri' }) imageUrl: string;
  @ApiProperty({ example: 0 }) order: number;
}

export class PreviewEventDto {
  @ApiProperty({ example: 'Wedding of Sara and Omar' }) title: string;
  @ApiProperty({ type: String, format: 'date-time' }) date: Date;
  @ApiProperty({ type: String, nullable: true }) locationName: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true }) locationCoordinates: unknown;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) locationUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) musicUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true, description: 'Cover image saved to the draft.' }) coverImageUrl: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true }) customConfig: unknown;
  @ApiProperty({ type: InvitationDesignSnapshotDto, nullable: true }) design: InvitationDesignSnapshotDto | null;
  @ApiProperty({ type: PreviewTemplateDto }) template: PreviewTemplateDto;
  @ApiProperty({ type: [PreviewImageDto] }) gallery: PreviewImageDto[];
}

export class InvitationDesignPreviewDto {
  @ApiProperty({ example: true }) isPreview: boolean;
  @ApiProperty({ example: 1 }) revision: number;
  @ApiProperty({ type: PreviewEventDto }) event: PreviewEventDto;
}

export class InvitationPreviewDto {
  @ApiProperty({ example: true }) isPreview: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt: Date;
  @ApiProperty({ type: PreviewEventDto }) event: PreviewEventDto;
}
