import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
  applyDecorators,
  type Type,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiParam,
  getSchemaPath,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { BillingService } from '../services/billing.service';
import {
  ValidateCouponDto,
  CreateOrderDto,
  SubmitCliqReceiptDto,
} from '../dto';
import { EventEntitlementsDto, PricingPlanDto } from '../dto/plan-entitlements.dto';
import { CreateEventUpgradeDto, EventUpgradeDto } from '../dto/event-upgrade.dto';

function ApiPlanResult(model: Type<unknown>, array = false, status = 200) {
  const item = { $ref: getSchemaPath(model) };
  return applyDecorators(ApiExtraModels(model), ApiResponse({
    status, description: 'Result in the standard API envelope.',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: status },
        message: { type: 'string' },
        timestamp: { type: 'string', format: 'date-time' },
        data: array ? { type: 'array', items: item } : item,
      },
    },
  }));
}

@ApiTags('Billing & Checkout')
@Controller()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('pricing-plans')
  @ApiOperation({
    summary: 'List active event pricing tiers',
    description: 'Lists available plans with the guest-record limit (excluding companions), display descriptions and enforced capability codes.',
  })
  @ApiPlanResult(PricingPlanDto, true)
  async getPricingPlans() {
    return this.billingService.getPricingPlans();
  }

  @Get('events/:eventId/entitlements')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard)
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({ summary: 'Read event plan, features and guest usage', description: 'Owner or administrator only. Paid entitlements come from the approved order snapshot. A pending order does not activate features.' })
  @ApiPlanResult(EventEntitlementsDto)
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'Event management access required.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  entitlements(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.billingService.getEventEntitlements(eventId, user.sub, user.role);
  }

  @Get('events/:eventId/upgrade')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard)
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({
    summary: 'Quote the upgrade from Basic to VIP',
    description: 'Event owner only. For a published, unexpired event with a completed Basic purchase. The cost is the current VIP price minus the amount actually paid for Basic, floored at zero. Returns the saved quote for a pending or completed upgrade.',
  })
  @ApiPlanResult(EventUpgradeDto)
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'The caller is not the event owner.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  @ApiResponse({ status: 409, description: 'Event is not eligible for the upgrade or a compatible VIP plan is unavailable.' })
  getUpgrade(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.billingService.getEventUpgrade(eventId, user.sub);
  }

  @Post('events/:eventId/upgrade')
  @ApiBearerAuth('JWT-auth')
  @UseGuards(JwtAuthGuard)
  @ApiParam({ name: 'eventId', format: 'uuid' })
  @ApiOperation({
    summary: 'Create or resume the Basic to VIP upgrade order',
    description: 'Send expectedAmountDue from the quote. Submit the CliQ receipt with the returned orderId when payment is due. VIP is activated after approval, or immediately when the difference is zero. The same event, public links, QR codes and guest replies are preserved.',
  })
  @ApiPlanResult(EventUpgradeDto, false, 201)
  @ApiResponse({ status: 400, description: 'Invalid input or event contents exceed the VIP snapshot limits.' })
  @ApiResponse({ status: 401, description: 'Missing or invalid Bearer token.' })
  @ApiResponse({ status: 403, description: 'The caller is not the event owner.' })
  @ApiResponse({ status: 404, description: 'Event not found.' })
  @ApiResponse({ status: 409, description: 'Upgrade unavailable or quote changed (UPGRADE_PRICE_CHANGED). Request a fresh quote.' })
  createUpgrade(
    @Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload, @Body() dto: CreateEventUpgradeDto,
  ) {
    return this.billingService.createEventUpgrade(eventId, user.sub, dto.expectedAmountDue);
  }

  @Post('coupons/validate')
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Validate promo coupon code against pricing tier',
    description: 'Calculates the discount amount and total price before placing an order.',
  })
  @ApiResponse({ status: 200, description: 'Coupon details and calculated totals' })
  async validateCoupon(@Body() dto: ValidateCouponDto) {
    return this.billingService.validateCoupon(dto);
  }

  @Post('orders')
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Initiate a checkout order for an event in DRAFT',
    description: 'Creates a pending order and snapshots pricing_plan_id, plan_max_guests and plan_capabilities. Existing guest records, gallery and tables must fit the plan. Payment approval rechecks limits and activates the snapshot.',
  })
  @ApiResponse({ status: 201, description: 'Pending order in data, including pricing_plan_id, plan_max_guests and plan_capabilities.' })
  @ApiResponse({ status: 400, description: 'Event cannot be checked out, guest limit exceeded (PLAN_GUEST_LIMIT_EXCEEDED), or draft content is not included in the plan (PLAN_CONTENT_NOT_INCLUDED).' })
  async createOrder(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateOrderDto,
  ) {
    return this.billingService.createOrder(user.sub, dto);
  }

  @Get('orders/my-orders')
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'List user orders history',
    description: 'Returns host orders, verification states, and associated events. A non-null upgrade_from_order_id identifies an upgrade, and amount is the additional charge.',
  })
  @ApiResponse({ status: 200, description: 'List of host orders' })
  async getMyOrders(@CurrentUser() user: JwtPayload) {
    return this.billingService.getMyOrders(user.sub);
  }

  @Get('orders/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get details of a specific order',
    description: 'Retrieves order metadata, manual CliQ receipt verification and the original Basic order ID for upgrades.',
  })
  @ApiResponse({ status: 200, description: 'Order details' })
  async getOrderById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.billingService.getOrderById(id, user.sub, user.role);
  }

  @Post('orders/:id/cliq-receipt')
  @ApiTags('CliQ Payments')
  @ApiBearerAuth('JWT-auth')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Upload CliQ manual transfer receipt',
    description:
      'Submits a CliQ payment screenshot for a pending checkout or upgrade order. Use the upgrade orderId for the transfer difference. The event keeps its current plan until approval.',
  })
  @ApiResponse({
    status: 201,
    description: 'Receipt successfully submitted and pending admin verification',
  })
  @ApiResponse({ status: 400, description: 'Invalid receipt or order no longer accepts payment.' })
  @ApiResponse({ status: 409, description: 'Order changed while submitting the receipt.' })
  async submitCliqReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SubmitCliqReceiptDto,
  ) {
    return this.billingService.submitCliqReceipt(id, user.sub, dto, user.role);
  }
}
