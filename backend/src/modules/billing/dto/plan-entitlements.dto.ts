import { ApiProperty } from '@nestjs/swagger';
import { PlanCapability } from '@prisma/client';

export class PricingPlanDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'premium-vip' }) slug: string;
  @ApiProperty({ example: 'VIP Royal Plan' }) name: string;
  @ApiProperty({ example: '35', description: 'Decimal price serialized as a string.' }) price: string;
  @ApiProperty({ example: 'JOD' }) currency: string;
  @ApiProperty({ example: 500, description: 'Number of guest records, excluding companions.' }) max_guests: number;
  @ApiProperty({ enum: PlanCapability, isArray: true, description: 'Machine-readable features enforced after payment.' }) capabilities: PlanCapability[];
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true, description: 'Display labels for the plan.' }) features: unknown;
  @ApiProperty({ example: true }) is_active: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}

export class EventEntitlementsDto {
  @ApiProperty({ enum: ['UNPAID', 'PAID', 'LEGACY'], description: 'LEGACY preserves access for older events without a recorded plan.' }) state: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) planId: string | null;
  @ApiProperty({ type: Number, nullable: true, example: 150 }) maxGuests: number | null;
  @ApiProperty({ example: 40 }) guestCount: number;
  @ApiProperty({ type: Number, nullable: true, example: 110 }) remainingGuestSlots: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 15, description: 'Gallery image limit. Drafts may prepare up to 15 images for preview. Legacy access uses null.' }) maxGalleryImages: number | null;
  @ApiProperty({ enum: PlanCapability, isArray: true }) capabilities: PlanCapability[];
}
