import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EventStatus,
  OrderStatus,
  PlanCapability,
  DiscountType,
  UserRole,
  type PricingPlan,
  type Coupon,
  type Event,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { readDraftGallery } from '../../events/invitation-gallery.snapshot';
import { designDefaults } from '../../events/invitation-design.config';
import { templateMediaFields } from '../../events/template-catalog';
import { CacheService } from '../../../core/cache/cache.service';
import { activeOrderQuery, assertEventFitsPlan, BASIC_PLAN_SLUG, GALLERY_IMAGE_LIMIT, lockPlanEvent, readEventPlan, VIP_PLAN_SLUG } from '../plan-policy';
import {
  ValidateCouponDto,
  CreateOrderDto,
  SubmitCliqReceiptDto,
} from '../dto';

export interface CouponValidationResult {
  valid: boolean;
  couponCode: string;
  originalPrice: number;
  discountAmount: number;
  finalTotal: number;
  currency: string;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Retrieves all active pricing plans.
   */
  async getPricingPlans(): Promise<PricingPlan[]> {
    return this.prisma.pricingPlan.findMany({
      where: { is_active: true },
      orderBy: { price: 'asc' },
    });
  }

  async getEventEntitlements(eventId: string, userId: string, role: UserRole) {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) throw new NotFoundException('Event not found');
      if (event.host_id !== userId && role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
        throw new ForbiddenException('You do not own this event');
      }
      const plan = await readEventPlan(tx, event);
      const guestCount = await tx.guest.count({ where: { event_id: eventId } });
      const maxGalleryImages = plan.state === 'LEGACY' ? null
        : plan.capabilities.includes(PlanCapability.PHOTO_GALLERY) || (plan.state === 'UNPAID' && event.status === EventStatus.DRAFT)
          ? GALLERY_IMAGE_LIMIT : 0;
      return {
        ...plan, guestCount, maxGalleryImages,
        remainingGuestSlots: plan.maxGuests === null ? null : Math.max(0, plan.maxGuests - guestCount),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async getEventUpgrade(eventId: string, userId: string) {
    return this.prisma.$transaction(async tx => {
      const event = await this.getUpgradeEvent(tx, eventId, userId);
      return this.resolveUpgrade(tx, event);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async createEventUpgrade(eventId: string, userId: string, expectedAmountDue: string) {
    return this.prisma.$transaction(async tx => {
      await this.getUpgradeEvent(tx, eventId, userId);
      await lockPlanEvent(tx, eventId);
      const event = await this.getUpgradeEvent(tx, eventId, userId);
      const offer = await this.resolveUpgrade(tx, event);
      const amount = new Prisma.Decimal(offer.amountDue);
      if (!amount.equals(expectedAmountDue)) {
        throw new ConflictException({ message: 'The upgrade price changed. Request a fresh quote.', error: 'UPGRADE_PRICE_CHANGED' });
      }
      if (offer.status !== 'AVAILABLE') return offer;
      await assertEventFitsPlan(tx, event.id, offer.maxGuests, offer.capabilities);
      const order = await tx.order.create({
        data: {
          event_id: event.id,
          user_id: userId,
          pricing_plan_id: offer.targetPlanId,
          plan_max_guests: offer.maxGuests,
          plan_capabilities: offer.capabilities,
          upgrade_from_order_id: offer.baseOrderId,
          upgrade_target_price: offer.vipPrice,
          amount,
          currency: offer.currency,
          status: amount.isZero() ? OrderStatus.COMPLETED : OrderStatus.PENDING,
        },
      });
      return { ...offer, orderId: order.id, status: order.status };
    });
  }

  private async getUpgradeEvent(tx: Prisma.TransactionClient, eventId: string, userId: string) {
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    if (event.host_id !== userId) throw new ForbiddenException('You do not own this event');
    return event;
  }

  private assertEventCanUpgrade(event: Event) {
    if (event.status !== EventStatus.PUBLISHED || (event.expires_at && event.expires_at <= new Date())) {
      throw new ConflictException('Only a published, unexpired event can be upgraded');
    }
  }

  private async resolveUpgrade(tx: Prisma.TransactionClient, event: Event) {
    this.assertEventCanUpgrade(event);
    const activeOrder = await tx.order.findFirst({
      ...activeOrderQuery(event.id),
      include: { pricingPlan: { select: { slug: true } }, upgradeFrom: true },
    });
    if (!activeOrder) throw new ConflictException('A completed Basic order with a recorded plan is required');
    const base = activeOrder.upgradeFrom ?? activeOrder;
    if (!base?.pricing_plan_id || base.plan_max_guests === null ||
        (!activeOrder.upgradeFrom && activeOrder.pricingPlan?.slug !== BASIC_PLAN_SLUG)) {
      throw new ConflictException('A completed Basic order with a recorded plan is required');
    }
    const saved = activeOrder.upgradeFrom ? activeOrder : await tx.order.findFirst({
      where: { event_id: event.id, status: OrderStatus.PENDING },
    });
    if (saved) {
      if (saved.upgrade_from_order_id !== base.id || saved.upgrade_target_price === null ||
          !saved.pricing_plan_id || saved.plan_max_guests === null) {
        throw new ConflictException('A different order is already pending for this event');
      }
      return {
        status: saved.status, orderId: saved.id, baseOrderId: base.id, fromPlanId: base.pricing_plan_id,
        targetPlanId: saved.pricing_plan_id, vipPrice: saved.upgrade_target_price.toFixed(2),
        basicPaid: base.amount.toFixed(2), amountDue: saved.amount.toFixed(2), currency: saved.currency,
        maxGuests: saved.plan_max_guests, capabilities: saved.plan_capabilities,
      };
    }
    const vip = await tx.pricingPlan.findUnique({ where: { slug: VIP_PLAN_SLUG } });
    if (!vip?.is_active || vip.currency !== base.currency || vip.max_guests < base.plan_max_guests ||
        base.plan_capabilities.some(capability => !vip.capabilities.includes(capability))) {
      throw new ConflictException('A compatible VIP plan is currently unavailable');
    }
    return {
      status: 'AVAILABLE' as const, orderId: null, baseOrderId: base.id, fromPlanId: base.pricing_plan_id,
      targetPlanId: vip.id, vipPrice: vip.price.toFixed(2), basicPaid: base.amount.toFixed(2),
      amountDue: Prisma.Decimal.max(0, vip.price.minus(base.amount)).toFixed(2), currency: vip.currency,
      maxGuests: vip.max_guests, capabilities: vip.capabilities,
    };
  }

  /**
   * Helper to calculate discounts given a plan and coupon.
   */
  calculateDiscount(originalPrice: number, coupon: Coupon): { discountAmount: number; finalTotal: number } {
    let discountAmount = 0;
    const discountVal = Number(coupon.discount_value);

    if (coupon.discount_type === DiscountType.PERCENTAGE) {
      discountAmount = (originalPrice * discountVal) / 100;
    } else {
      discountAmount = discountVal;
    }

    if (discountAmount > originalPrice) {
      discountAmount = originalPrice;
    }

    const finalTotal = Math.max(0, Number((originalPrice - discountAmount).toFixed(2)));
    return {
      discountAmount: Number(discountAmount.toFixed(2)),
      finalTotal,
    };
  }

  /**
   * Validates a coupon code against a chosen plan and returns calculations.
   */
  async validateCoupon(dto: ValidateCouponDto): Promise<CouponValidationResult> {
    const plan = await this.prisma.pricingPlan.findUnique({
      where: { id: dto.planId },
    });

    if (!plan || !plan.is_active) {
      throw new NotFoundException('Selected pricing plan not found or inactive');
    }

    const coupon = await this.prisma.coupon.findUnique({
      where: { code: dto.code.trim().toUpperCase() },
    });

    if (!coupon || !coupon.is_active) {
      throw new BadRequestException('Invalid or inactive coupon code');
    }

    if (coupon.expires_at && new Date() > coupon.expires_at) {
      throw new BadRequestException('This coupon code has expired');
    }

    if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
      throw new BadRequestException('This coupon code has reached its maximum usage limit');
    }

    const originalPrice = Number(plan.price);
    const { discountAmount, finalTotal } = this.calculateDiscount(originalPrice, coupon);

    return {
      valid: true,
      couponCode: coupon.code,
      originalPrice,
      discountAmount,
      finalTotal,
      currency: plan.currency,
    };
  }

  /**
   * Creates a new pending checkout order for an event.
   */
  async createOrder(userId: string, dto: CreateOrderDto) {
    const event = await this.prisma.event.findUnique({
      where: { id: dto.eventId },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (event.host_id !== userId) {
      throw new ForbiddenException('You do not own this event');
    }

    if (event.status !== EventStatus.DRAFT) {
      throw new BadRequestException(
        `Event cannot be checked out because it is already in ${event.status} status`,
      );
    }

    const pendingOrder = await this.prisma.order.findFirst({
      where: { event_id: event.id, status: OrderStatus.PENDING },
      select: { id: true },
    });
    if (pendingOrder) throw new BadRequestException('This event already has a pending order');

    const plan = await this.prisma.pricingPlan.findUnique({
      where: { id: dto.planId },
    });

    if (!plan || !plan.is_active) {
      throw new NotFoundException('Pricing plan not found or inactive');
    }

    let finalAmount = Number(plan.price);

    if (dto.couponCode && dto.couponCode.trim().length > 0) {
      const couponRes = await this.validateCoupon({
        code: dto.couponCode.trim(),
        planId: plan.id,
      });
      finalAmount = couponRes.finalTotal;
    }

    let order;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        await lockPlanEvent(tx, event.id);
        const current = await tx.event.findUnique({ where: { id: event.id }, select: { status: true } });
        if (current?.status !== EventStatus.DRAFT) throw new BadRequestException('Event is no longer a draft');
        const completedOrder = await tx.order.findFirst({
          where: { event_id: event.id, status: OrderStatus.COMPLETED },
          select: { id: true },
        });
        if (completedOrder) throw new BadRequestException('This event already has a completed order');
        await assertEventFitsPlan(tx, event.id, plan.max_guests, plan.capabilities);
        return tx.order.create({
          data: {
            event_id: event.id,
            user_id: userId,
            pricing_plan_id: plan.id,
            plan_max_guests: plan.max_guests,
            plan_capabilities: plan.capabilities,
            amount: finalAmount,
            currency: plan.currency,
            status: OrderStatus.PENDING,
            transaction_reference: dto.couponCode?.trim() ? `COUPON:${dto.couponCode.trim().toUpperCase()}` : null,
          },
          include: { event: { select: { id: true, event_title: true, status: true, event_date: true } } },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('This event already has a pending order');
      }
      throw error;
    }

    return order;
  }

  /**
   * Retrieves all orders created by the authenticated user.
   */
  async getMyOrders(userId: string) {
    return this.prisma.order.findMany({
      where: { user_id: userId },
      orderBy: { createdAt: 'desc' },
      include: {
        event: {
          select: {
            id: true,
            event_title: true,
            status: true,
            slug: true,
            event_date: true,
          },
        },
        manualVerification: true,
      },
    });
  }

  /**
   * Retrieves a specific order by ID with ownership validation.
   */
  async getOrderById(orderId: string, userId: string, userRole: UserRole = UserRole.HOST) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        event: true,
        manualVerification: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (userRole !== UserRole.ADMIN && userRole !== UserRole.SUPER_ADMIN && order.user_id !== userId) {
      throw new ForbiddenException('You do not have permission to view this order');
    }

    return order;
  }

  /**
   * Submits a Jordanian CliQ transfer receipt screenshot for manual verification.
   */
  async submitCliqReceipt(
    orderId: string,
    userId: string,
    dto: SubmitCliqReceiptDto,
    userRole?: UserRole,
  ) {
    const order = await this.getOrderById(orderId, userId, userRole);

    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException(
        `Receipt cannot be submitted for order with status "${order.status}"`,
      );
    }

    const verification = await this.prisma.$transaction(async tx => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING },
        data: { payment_provider: 'CLIQ_MANUAL' },
      });
      if (claimed.count !== 1) throw new ConflictException('Order is no longer pending');
      const receipt = {
        receipt_image_url: dto.receiptImageUrl,
        sender_name: dto.senderName.trim(),
        cliq_reference: dto.cliqReference?.trim() ?? null,
      };
      return tx.manualPaymentVerification.upsert({
        where: { order_id: order.id }, update: receipt, create: { order_id: order.id, ...receipt },
      });
    });

    return {
      message: 'CliQ receipt submitted successfully and is pending administrative review',
      orderId: order.id,
      verification,
    };
  }

  /**
   * Completes an order atomically:
   * 1. Updates Order to COMPLETED.
   * 2. Atomically increments coupon used_count if a coupon was used.
   * 3. Transitions associated event to PUBLISHED, sets published_at, computes expires_at, and ensures a unique slug.
   * 4. Invalidates event cache.
   */
  async completeOrder(orderId: string, verifiedByUserId?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        event: true,
        manualVerification: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.status === OrderStatus.COMPLETED) {
      return {
        alreadyCompleted: true,
        order,
      };
    }

    // Determine unique slug for the event
    let eventSlug = order.event.slug;
    if (!eventSlug) {
      const baseSlug = order.event.event_title
        .toLowerCase()
        .replace(/[^\w\u0621-\u064A]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
      eventSlug = `${baseSlug || 'event'}-${crypto.randomUUID().slice(0, 8)}`;
    }

    // Compute expiration date (default 14 days after event date)
    const gracePeriodDays = 14;
    const expiresAt = new Date(order.event.event_date);
    expiresAt.setDate(expiresAt.getDate() + gracePeriodDays);

    // Check if coupon was used from transaction_reference
    const couponCode = order.transaction_reference?.startsWith('COUPON:')
      ? order.transaction_reference.replace('COUPON:', '').trim()
      : null;

    // Run atomic transaction
    const result = await this.prisma.$transaction(async (tx) => {
      await lockPlanEvent(tx, order.event_id);
      let currentEvent: Event | null = null;
      if (order.upgrade_from_order_id) {
        currentEvent = await tx.event.findUniqueOrThrow({ where: { id: order.event_id } });
        this.assertEventCanUpgrade(currentEvent);
        const activeOrder = await tx.order.findFirst({ ...activeOrderQuery(order.event_id), select: { id: true } });
        if (activeOrder?.id === order.id) throw new BadRequestException('Order is already completed');
        if (activeOrder?.id !== order.upgrade_from_order_id) {
          throw new ConflictException('The event plan changed before the upgrade was approved');
        }
        if (!order.manualVerification || !verifiedByUserId) {
          throw new BadRequestException('An administrator must verify the upgrade payment receipt');
        }
      }
      if (order.plan_max_guests !== null) {
        await assertEventFitsPlan(tx, order.event_id, order.plan_max_guests, order.plan_capabilities);
      }
      // Claim the pending order once, even when two admins approve concurrently.
      const claimedOrder = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING },
        data: { status: OrderStatus.COMPLETED },
      });
      if (claimedOrder.count !== 1) {
        throw new BadRequestException('Order is no longer pending');
      }

      // 2. Mark verification verified if present
      if (order.manualVerification) {
        await tx.manualPaymentVerification.update({
          where: { order_id: order.id },
          data: {
            verified_by: verifiedByUserId ?? null,
            verified_at: new Date(),
          },
        });
      }

      // 3. Increment coupon usage if used
      if (couponCode) {
        const coupon = await tx.coupon.findUnique({ where: { code: couponCode } });
        if (!coupon || !coupon.is_active || (coupon.expires_at && coupon.expires_at < new Date())) {
          throw new BadRequestException('Coupon is no longer valid');
        }
        const redeemed = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            is_active: true,
            ...(coupon.max_uses === null ? {} : { used_count: { lt: coupon.max_uses } }),
          },
          data: { used_count: { increment: 1 } },
        });
        if (redeemed.count !== 1) throw new BadRequestException('Coupon usage limit reached');
      }

      if (currentEvent) {
        const updatedOrder = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
        return { updatedOrder, updatedEvent: currentEvent };
      }

      // A second pending order must not republish the same event.
      const [claimedEvent] = await tx.event.updateManyAndReturn({
        where: { id: order.event_id, status: EventStatus.DRAFT },
        data: { status: EventStatus.PUBLISHED },
        select: { cover_draft_url: true, cover_revision: true, music_draft_url: true, music_revision: true, gallery_revision: true },
      });
      if (!claimedEvent) throw new BadRequestException('Event is no longer a draft');

      const gallery = await readDraftGallery(tx, order.event_id);
      const design = await tx.invitationDesign.findUnique({ where: { eventId: order.event_id } });
      if (design) {
        await tx.invitationDesign.update({
          where: { eventId: order.event_id },
          data: {
            publishedRevision: design.revision,
            publishedConfig: design.draftConfig as Prisma.InputJsonValue,
          },
        });
      } else {
        const event = await tx.event.findUniqueOrThrow({
          where: { id: order.event_id },
          select: { event_title: true, template: { include: templateMediaFields } },
        });
        const defaults = designDefaults(event.template, event.event_title, gallery.length > 0);
        await tx.invitationDesign.create({
          data: { eventId: order.event_id, revision: 1, draftConfig: defaults, publishedRevision: 1, publishedConfig: defaults },
        });
      }

      // 4. Finish event publication
      const updatedEvent = await tx.event.update({
        where: { id: order.event_id },
        data: {
          status: EventStatus.PUBLISHED,
          slug: eventSlug,
          published_at: new Date(),
          expires_at: expiresAt,
          cover_published_url: claimedEvent.cover_draft_url,
          cover_published_revision: claimedEvent.cover_draft_url ? claimedEvent.cover_revision : null,
          gallery_published: gallery,
          gallery_published_revision: claimedEvent.gallery_revision,
          ...(claimedEvent.music_revision > 0 && {
            music_url: claimedEvent.music_draft_url, music_published_revision: claimedEvent.music_revision,
          }),
        },
      });

      const updatedOrder = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
      return { updatedOrder, updatedEvent };
    });

    // Invalidate event caches
    if (result.updatedEvent.slug) await this.cacheService.invalidatePrefix(`event:slug:${result.updatedEvent.slug}`);
    await this.cacheService.invalidatePrefix(`event:${order.event_id}`);

    this.logger.log(`Order ${order.id} completed for event ${order.event_id}`);

    return {
      message: order.upgrade_from_order_id ? 'Upgrade completed and VIP activated' : 'Order completed successfully and event published',
      order: result.updatedOrder,
      event: result.updatedEvent,
    };
  }
}
