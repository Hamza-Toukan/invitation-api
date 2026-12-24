import { IsIn, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { EventStatus } from '@prisma/client';

const PUBLICATION_STATUSES = [EventStatus.DRAFT, EventStatus.PUBLISHED, EventStatus.EXPIRED] as const;

export class UpdateEventStatusDto {
  @ApiProperty({ enum: [...PUBLICATION_STATUSES], example: EventStatus.PUBLISHED, description: 'Publication state. Cancellation uses the host confirmation flow.' })
  @IsNotEmpty()
  @IsIn(PUBLICATION_STATUSES)
  status: EventStatus;
}
