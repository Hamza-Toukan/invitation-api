import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EventStatus, TemplateCategory } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsIn, IsInt, IsNotEmpty, IsString, Matches, MaxLength, Min, ValidateIf } from 'class-validator';
import { DESIGN_FONTS, DESIGN_SECTIONS, DESIGN_TEXT_LIMITS, FEATURE_TEXT_LIMIT, HEX_COLOR, type DesignFont, type DesignSection } from '../invitation-design.config';
import { COVER_LAYOUTS, COVER_OVERLAYS, IMAGE_FOCUS, ORNAMENTS, type TemplatePresentation } from '../template-presentation';

export class PublishInvitationDesignDto {
  @ApiProperty({ example: 1, minimum: 0, description: 'Revision returned by the design or preview endpoint.' })
  @IsInt()
  @Min(0)
  expectedRevision: number;
}

export class SaveInvitationDesignDto extends PublishInvitationDesignDto {
  @ApiPropertyOptional({ maxLength: DESIGN_TEXT_LIMITS.heading, example: 'حفل زفاف أحمد وسارة' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @IsNotEmpty()
  @MaxLength(DESIGN_TEXT_LIMITS.heading)
  heading?: string;

  @ApiPropertyOptional({ maxLength: DESIGN_TEXT_LIMITS.welcomeMessage, example: 'نتشرّف بدعوتكم لمشاركتنا فرحتنا.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(DESIGN_TEXT_LIMITS.welcomeMessage)
  welcomeMessage?: string;

  @ApiPropertyOptional({ maxLength: DESIGN_TEXT_LIMITS.closingText, example: 'بانتظاركم' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(DESIGN_TEXT_LIMITS.closingText)
  closingText?: string;

  @ApiPropertyOptional({ maxLength: FEATURE_TEXT_LIMIT, description: 'Engagement template only. Text rendered in ENGAGEMENT_ANNOUNCEMENT.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(FEATURE_TEXT_LIMIT)
  announcementText?: string;

  @ApiPropertyOptional({ maxLength: FEATURE_TEXT_LIMIT, description: 'Graduation template only. Text rendered in GRADUATION_ACHIEVEMENT.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(FEATURE_TEXT_LIMIT)
  achievementText?: string;

  @ApiPropertyOptional({ example: '#D4AF37' })
  @ValidateIf((_, value) => value !== undefined)
  @Matches(HEX_COLOR)
  primaryColor?: string;

  @ApiPropertyOptional({ example: '#FFF9ED' })
  @ValidateIf((_, value) => value !== undefined)
  @Matches(HEX_COLOR)
  backgroundColor?: string;

  @ApiPropertyOptional({ example: '#292524' })
  @ValidateIf((_, value) => value !== undefined)
  @Matches(HEX_COLOR)
  textColor?: string;

  @ApiPropertyOptional({ enum: [...DESIGN_FONTS] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(DESIGN_FONTS)
  font?: DesignFont;

  @ApiPropertyOptional({
    enum: [...DESIGN_SECTIONS], isArray: true,
    description: 'Replaces the ordered display sections. COVER is required. GALLERY depends on the paid plan.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(DESIGN_SECTIONS, { each: true })
  sections?: DesignSection[];
}

class TemplatePresentationDto implements TemplatePresentation {
  @ApiProperty({ enum: COVER_LAYOUTS, description: 'Layout used to render the cover.' })
  coverLayout: TemplatePresentation['coverLayout'];
  @ApiProperty({ enum: COVER_OVERLAYS, description: 'Text-contrast overlay for a full-bleed cover. Other layouts use NONE.' })
  coverOverlay: TemplatePresentation['coverOverlay'];
  @ApiProperty({ enum: IMAGE_FOCUS, description: 'Vertical image focus for a cropped cover.' })
  imageFocus: TemplatePresentation['imageFocus'];
  @ApiProperty({ enum: ORNAMENTS, description: 'Ornament style applied by the invitation renderer.' })
  ornament: TemplatePresentation['ornament'];
}

export class InvitationDesignSnapshotDto {
  @ApiProperty({ example: 1 }) schemaVersion: number;
  @ApiProperty({ example: 'classic-royal-wedding' }) templateSlug: string;
  @ApiPropertyOptional({ enum: TemplateCategory }) templateCategory?: TemplateCategory;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Snapshot of the template cover reference. Use event.template.previewImageUrl for rendering.' }) templatePreviewImageUrl?: string | null;
  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true, description: 'Default cover captured with the template design.' }) templateCoverImageUrl?: string | null;
  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true, description: 'Default music captured with the template design.' }) templateMusicUrl?: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true }) templateConfig: unknown;
  @ApiPropertyOptional({ type: TemplatePresentationDto, description: 'Cover rendering choices captured in the design. Designs saved before the presentation presets may omit this field.' })
  presentation?: TemplatePresentationDto;
  @ApiProperty({ example: 'حفل زفاف أحمد وسارة' }) heading: string;
  @ApiProperty() welcomeMessage: string;
  @ApiProperty() closingText: string;
  @ApiPropertyOptional({ description: 'Engagement announcement text.' }) announcementText?: string;
  @ApiPropertyOptional({ description: 'Graduation achievement text.' }) achievementText?: string;
  @ApiProperty({ example: '#D4AF37' }) primaryColor: string;
  @ApiProperty({ example: '#FFF9ED' }) backgroundColor: string;
  @ApiProperty({ example: '#292524' }) textColor: string;
  @ApiProperty({ enum: [...DESIGN_FONTS] }) font: DesignFont;
  @ApiProperty({ enum: [...DESIGN_SECTIONS], isArray: true }) sections: DesignSection[];
}

class InvitationDesignSectionDto {
  @ApiProperty({ enum: [...DESIGN_SECTIONS] }) id: DesignSection;
  @ApiProperty() required: boolean;
  @ApiProperty({ type: String, nullable: true }) requiredCapability: string | null;
}

export class InvitationDesignOptionsDto {
  @ApiProperty({ format: 'uuid' }) templateId: string;
  @ApiProperty({ type: InvitationDesignSnapshotDto }) defaults: InvitationDesignSnapshotDto;
  @ApiProperty({ enum: [...DESIGN_FONTS], isArray: true }) fonts: DesignFont[];
  @ApiProperty({ type: [InvitationDesignSectionDto] }) sections: InvitationDesignSectionDto[];
  @ApiProperty({ type: [String], example: ['primaryColor', 'backgroundColor', 'textColor'] }) colorFields: string[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' }, example: DESIGN_TEXT_LIMITS }) textLimits: Record<string, number>;
}

export class InvitationDesignStateDto {
  @ApiProperty() revision: number;
  @ApiProperty({ type: Number, nullable: true }) publishedRevision: number | null;
  @ApiProperty({ enum: EventStatus }) eventStatus: EventStatus;
  @ApiProperty({ type: InvitationDesignSnapshotDto }) draft: InvitationDesignSnapshotDto;
  @ApiProperty({ type: InvitationDesignSnapshotDto, nullable: true }) published: InvitationDesignSnapshotDto | null;
}
