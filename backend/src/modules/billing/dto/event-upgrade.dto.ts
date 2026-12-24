import { ApiProperty } from '@nestjs/swagger';
import { PlanCapability } from '@prisma/client';
import { IsString, Matches } from 'class-validator';

export class CreateEventUpgradeDto {
  @ApiProperty({ example: '20.00', description: 'The amountDue from the upgrade quote, as a decimal string.' })
  @IsString()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  expectedAmountDue: string;
}

export class EventUpgradeDto {
  @ApiProperty({ enum: ['AVAILABLE', 'PENDING', 'COMPLETED'] }) status: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) orderId: string | null;
  @ApiProperty({ format: 'uuid' }) baseOrderId: string;
  @ApiProperty({ format: 'uuid' }) fromPlanId: string;
  @ApiProperty({ format: 'uuid' }) targetPlanId: string;
  @ApiProperty({ example: '35.00', description: 'VIP price captured when the upgrade is ordered.' }) vipPrice: string;
  @ApiProperty({ example: '15.00', description: 'Amount actually paid for Basic, after any discount.' }) basicPaid: string;
  @ApiProperty({ example: '20.00', description: 'Additional payment due, floored at zero.' }) amountDue: string;
  @ApiProperty({ example: 'JOD' }) currency: string;
  @ApiProperty({ example: 500 }) maxGuests: number;
  @ApiProperty({ enum: PlanCapability, isArray: true }) capabilities: PlanCapability[];
}
