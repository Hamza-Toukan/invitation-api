import { ApiProperty } from '@nestjs/swagger';
import { CoordinatorPermission, EventStatus, GuestStatus } from '@prisma/client';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsEnum } from 'class-validator';
import { AddReceptionMemberDto } from './reception.dto';
import { RsvpAnswerDto } from './rsvp-question.dto';

export class SetEventCoordinatorDto extends AddReceptionMemberDto {
  @ApiProperty({
    enum: CoordinatorPermission, isArray: true, example: ['GUESTS_WRITE', 'RSVP_READ'],
    description: 'Replaces all permissions for this account. Writes imply read within their own scope. GUESTS_DELETE is separate and allows deleting the guest and their answers.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(CoordinatorPermission, { each: true })
  permissions: CoordinatorPermission[];
}

export class EventCoordinatorDto {
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty({ type: String, nullable: true }) name: string | null;
  @ApiProperty() phoneNumber: string;
  @ApiProperty({ enum: CoordinatorPermission, isArray: true }) permissions: CoordinatorPermission[];
  @ApiProperty({ type: String, format: 'date-time' }) addedAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt: Date;
}

export class CoordinatorEventDto {
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty() title: string;
  @ApiProperty({ type: String, format: 'date-time' }) date: Date;
  @ApiProperty({ enum: EventStatus }) status: EventStatus;
  @ApiProperty({ enum: CoordinatorPermission, isArray: true }) permissions: CoordinatorPermission[];
}

class RecordedRsvpGuestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: [GuestStatus.ACCEPTED, GuestStatus.DECLINED] }) status: GuestStatus;
  @ApiProperty() companionsConfirmed: number;
  @ApiProperty({ type: [RsvpAnswerDto] }) rsvpAnswers: RsvpAnswerDto[];
}

export class RecordedRsvpDto {
  @ApiProperty({ example: 'Guest RSVP recorded' }) message: string;
  @ApiProperty({ type: RecordedRsvpGuestDto }) guest: RecordedRsvpGuestDto;
}
