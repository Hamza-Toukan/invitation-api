import { ApiProperty } from '@nestjs/swagger';
import { GuestStatus } from '@prisma/client';

export class ReminderPreviewGuestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Sara Ahmad' }) guest_name: string;
  @ApiProperty({ example: '+962791234567' }) phone_number: string;
}

export class QuestionReminderPreviewGuestDto extends ReminderPreviewGuestDto {
  @ApiProperty({ enum: [GuestStatus.PENDING, GuestStatus.ACCEPTED], example: 'ACCEPTED' })
  status: GuestStatus;
}
