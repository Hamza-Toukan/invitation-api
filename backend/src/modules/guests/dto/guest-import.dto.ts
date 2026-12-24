import { ApiProperty } from '@nestjs/swagger';

class GuestImportRowDto {
  @ApiProperty({ example: 4, description: 'Original Excel row number, with the header on row 1.' })
  rowNumber: number;

  @ApiProperty({ type: String, nullable: true }) guestName: string | null;
  @ApiProperty({ type: String, nullable: true }) phoneNumber: string | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 20 }) companionsAllowed: number | null;
  @ApiProperty({ type: String, nullable: true }) notes: string | null;
  @ApiProperty({ enum: ['VALID', 'DUPLICATE', 'ERROR'] }) status: string;
  @ApiProperty({
    enum: ['INVALID_PHONE', 'MISSING_NAME_OR_PHONE', 'INVALID_COMPANIONS', 'PHONE_ALREADY_IN_EVENT', 'PHONE_REPEATED_IN_FILE'],
    nullable: true,
  })
  issue: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'The earlier eligible Excel row for a number repeated in the file.' })
  duplicateOfRow: number | null;
}

class GuestImportQuotaDto {
  @ApiProperty({ example: 100 }) existingGuests: number;
  @ApiProperty({ type: Number, nullable: true, example: 150 }) maxGuests: number | null;
  @ApiProperty({ type: Number, nullable: true, example: 50, description: 'Slots available before importing. Null means there is no enforced quota.' })
  remainingSlots: number | null;
  @ApiProperty({ example: 12, description: 'Guest records that would use one slot each. Companions use no extra slots.' })
  invitationsToAdd: number;
  @ApiProperty({ example: 0 }) exceedsBy: number;
}

export class GuestImportPreviewDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) previewId: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiresAt: Date | null;
  @ApiProperty({ description: 'At least one valid row fits the available guest slots. Only valid rows are saved on confirmation.' })
  canConfirm: boolean;
  @ApiProperty({ type: [GuestImportRowDto] }) rows: GuestImportRowDto[];
  @ApiProperty({ example: 12 }) validRows: number;
  @ApiProperty({ example: 2 }) duplicatePhoneRows: number;
  @ApiProperty({ example: 1 }) invalidRows: number;
  @ApiProperty({ type: GuestImportQuotaDto }) quota: GuestImportQuotaDto;
}

export class ConfirmGuestImportDto {
  @ApiProperty({ format: 'uuid' }) previewId: string;
  @ApiProperty({ example: 12 }) totalImported: number;
}
