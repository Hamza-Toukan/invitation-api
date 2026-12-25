import { ApiProperty } from '@nestjs/swagger';
import { TemplateCategory } from '@prisma/client';
import { IsString, Matches } from 'class-validator';
import { InvitationDesignSnapshotDto } from './invitation-design.dto';
import { RsvpQuestionDto } from '../../guests/dto/rsvp-question.dto';

export class InvitationPreviewLinkDto {
  @ApiProperty({ example: 'pv_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', description: 'Opaque secret for opening the preview. Creating a new link replaces the previous one.' })
  token: string;

  @ApiProperty({ example: '/api/v1/invitation-previews/pv_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', description: 'Path on the API origin that returns the read-only preview JSON. A web client can use the token in its own preview page.' })
  previewPath: string;

  @ApiProperty({ type: String, format: 'date-time', description: 'UTC expiry. Every newly issued link is valid for up to 48 hours.' })
  expiresAt: Date;
}

export class PreviewTemplateDto {
  @ApiProperty({ example: 'classic-royal-wedding' }) slug: string;
  @ApiProperty({ enum: TemplateCategory }) category: TemplateCategory;
  @ApiProperty({ type: String, format: 'uri', nullable: true, description: 'Default template image, suitable as a fallback when coverImageUrl is missing.' }) previewImageUrl: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true }) config: unknown;
}

class PreviewImageDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uri' }) imageUrl: string;
  @ApiProperty({ example: 0 }) order: number;
}

export class PreviewEventDto {
  @ApiProperty({ example: 'Wedding of Sara and Omar' }) title: string;
  @ApiProperty({ type: String, format: 'date-time', description: 'Exact event time in UTC.' }) date: Date;
  @ApiProperty({ example: 'Asia/Amman', description: 'IANA timezone of the event venue.' }) timeZone: string;
  @ApiProperty({ type: String, nullable: true }) locationName: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true }) locationCoordinates: unknown;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) locationUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true, description: 'Invitation music or template default when the host has not selected music or silence.' }) musicUrl: string | null;
  @ApiProperty({ type: String, format: 'uri', nullable: true, description: 'Invitation cover image or the linked template cover.' }) coverImageUrl: string | null;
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

class FullPreviewEventDto extends PreviewEventDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) rsvpDeadline: Date | null;
  @ApiProperty({ type: [RsvpQuestionDto] }) rsvpQuestions: RsvpQuestionDto[];
}

export class FullInvitationPreviewDto {
  @ApiProperty({ example: true }) isPreview: boolean;
  @ApiProperty({ description: 'True when the active invitation and current plan allow this draft to be published.' }) canPublish: boolean;
  @ApiProperty({ description: 'Version of the complete preview. Pass it back unchanged to publish.' }) previewVersion: string;
  @ApiProperty({ type: FullPreviewEventDto }) event: FullPreviewEventDto;
}

export class PublishFullInvitationDto {
  @ApiProperty({ pattern: '^[a-f0-9]{64}$', description: 'Version returned by the complete preview endpoint.' })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  previewVersion: string;
}

export class PublishedFullInvitationDto {
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ description: 'Version of the draft that was published.' }) previewVersion: string;
}

export class InvitationPreviewDto {
  @ApiProperty({ example: true }) isPreview: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt: Date;
  @ApiProperty({ type: PreviewEventDto }) event: PreviewEventDto;
}
