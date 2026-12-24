import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EventStatus, OrderStatus, DiscountType, Prisma } from '@prisma/client';
import { BillingService } from './billing.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../core/cache/cache.service';

describe('BillingService', () => {
  let service: BillingService;
  let mockPrisma: {
    pricingPlan: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
    };
    coupon: {
      findUnique: jest.Mock;
      updateMany: jest.Mock;
    };
    event: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    order: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      findFirst: jest.Mock;
    };
    manualPaymentVerification: {
      upsert: jest.Mock;
      update: jest.Mock;
    };
    guest: { count: jest.Mock };
    eventGallery: { count: jest.Mock };
    eventTable: { count: jest.Mock };
    invitationDesign: { findUnique: jest.Mock; update: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  let mockCacheService: {
    invalidatePrefix: jest.Mock;
  };

  const userId = '11111111-1111-1111-1111-111111111111';
  const eventId = '22222222-2222-2222-2222-222222222222';
  const planId = '33333333-3333-3333-3333-333333333333';
  const orderId = '44444444-4444-4444-4444-444444444444';

  beforeEach(() => {
    mockPrisma = {
      pricingPlan: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      coupon: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      event: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      order: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      manualPaymentVerification: {
        upsert: jest.fn(),
        update: jest.fn(),
      },
      guest: { count: jest.fn().mockResolvedValue(0) },
      eventGallery: { count: jest.fn().mockResolvedValue(0) },
      eventTable: { count: jest.fn().mockResolvedValue(0) },
      invitationDesign: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn(), update: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([{ id: eventId }]),
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    mockCacheService = {
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    };

    service = new BillingService(
      mockPrisma as unknown as PrismaService,
      mockCacheService as unknown as CacheService,
    );
  });

  describe('validateCoupon', () => {
    it('should calculate percentage discount accurately', async () => {
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: planId,
        price: 35.0,
        currency: 'JOD',
        is_active: true,
      });

      mockPrisma.coupon.findUnique.mockResolvedValue({
        code: 'SAVE20',
        discount_type: DiscountType.PERCENTAGE,
        discount_value: 20,
        max_uses: 100,
        used_count: 10,
        is_active: true,
        expires_at: null,
      });

      const res = await service.validateCoupon({
        code: 'SAVE20',
        planId,
      });

      expect(res.valid).toBe(true);
      expect(res.originalPrice).toBe(35.0);
      expect(res.discountAmount).toBe(7.0);
      expect(res.finalTotal).toBe(28.0);
    });

    it('should calculate fixed amount discount accurately', async () => {
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: planId,
        price: 15.0,
        currency: 'JOD',
        is_active: true,
      });

      mockPrisma.coupon.findUnique.mockResolvedValue({
        code: 'MINUS5',
        discount_type: DiscountType.FIXED_AMOUNT,
        discount_value: 5,
        max_uses: 50,
        used_count: 2,
        is_active: true,
        expires_at: null,
      });

      const res = await service.validateCoupon({
        code: 'MINUS5',
        planId,
      });

      expect(res.valid).toBe(true);
      expect(res.discountAmount).toBe(5.0);
      expect(res.finalTotal).toBe(10.0);
    });

    it('should throw BadRequestException if coupon is expired', async () => {
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: planId,
        price: 15.0,
        is_active: true,
      });

      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 1);

      mockPrisma.coupon.findUnique.mockResolvedValue({
        code: 'EXPIRED',
        is_active: true,
        expires_at: pastDate,
      });

      await expect(
        service.validateCoupon({ code: 'EXPIRED', planId }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if coupon reached max uses', async () => {
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: planId,
        price: 15.0,
        is_active: true,
      });

      mockPrisma.coupon.findUnique.mockResolvedValue({
        code: 'EXHAUSTED',
        is_active: true,
        max_uses: 5,
        used_count: 5,
        expires_at: null,
      });

      await expect(
        service.validateCoupon({ code: 'EXHAUSTED', planId }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('createOrder', () => {
    it('rejects another pending order for the event', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: userId, status: EventStatus.DRAFT });
      mockPrisma.order.findFirst.mockResolvedValue({ id: orderId });
      await expect(service.createOrder(userId, { eventId, planId })).rejects.toThrow(BadRequestException);
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException if user does not own event', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({
        id: eventId,
        host_id: 'someone-else',
        status: EventStatus.DRAFT,
      });

      await expect(
        service.createOrder(userId, { eventId, planId }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException if event is not in DRAFT', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({
        id: eventId,
        host_id: userId,
        status: EventStatus.PUBLISHED,
      });

      await expect(
        service.createOrder(userId, { eventId, planId }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should create pending order with plan amount', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({
        id: eventId,
        host_id: userId,
        status: EventStatus.DRAFT,
      });

      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: planId,
        price: 35.0,
        currency: 'JOD',
        is_active: true,
        max_guests: 500,
        capabilities: ['PHOTO_GALLERY'],
      });

      mockPrisma.order.create.mockResolvedValue({
        id: orderId,
        amount: 35.0,
        currency: 'JOD',
        status: OrderStatus.PENDING,
      });

      const order = await service.createOrder(userId, { eventId, planId });
      expect(order).toHaveProperty('id', orderId);
      expect(mockPrisma.order.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          event_id: eventId,
          user_id: userId,
          pricing_plan_id: planId,
          plan_max_guests: 500,
          plan_capabilities: ['PHOTO_GALLERY'],
          amount: 35.0,
          currency: 'JOD',
          status: OrderStatus.PENDING,
        }),
        include: expect.any(Object),
      });
    });

    it('rejects a draft above the selected guest limit or with an unsupported gallery', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: userId, status: EventStatus.DRAFT });
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({ id: planId, is_active: true, price: 10, max_guests: 150, capabilities: [] });
      mockPrisma.guest.count.mockResolvedValueOnce(151).mockResolvedValueOnce(150);
      mockPrisma.eventGallery.count.mockResolvedValueOnce(1);

      await expect(service.createOrder(userId, { eventId, planId })).rejects.toThrow('allows 150 guest invitations');
      await expect(service.createOrder(userId, { eventId, planId })).rejects.toThrow('allows 0 gallery images');
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });

    it('rejects a Basic checkout when the editor selected Gallery without any photos', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: userId, status: EventStatus.DRAFT });
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({ id: planId, is_active: true, price: 15, max_guests: 150, capabilities: [] });
      mockPrisma.invitationDesign.findUnique.mockResolvedValue({ draftConfig: { sections: ['COVER', 'GALLERY'] } });
      await expect(service.createOrder(userId, { eventId, planId })).rejects.toThrow('gallery section');
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });
  });

  describe('completeOrder', () => {
    it.each([true, false])('atomically publishes an event (saved design: %s)', async hasSavedDesign => {
      const mockOrder = {
        id: orderId,
        event_id: eventId,
        status: OrderStatus.PENDING,
        plan_max_guests: null,
        transaction_reference: 'COUPON:SAVE20',
        manualVerification: { order_id: orderId },
        event: {
          id: eventId,
          event_title: 'Wedding of Hamza & Noor',
          event_date: new Date('2026-11-20'),
          slug: null,
          status: EventStatus.DRAFT,
        },
      };

      mockPrisma.order.findUnique.mockResolvedValue(mockOrder);
      const draftConfig = { schemaVersion: 1, heading: 'Wedding', sections: ['COVER'] };
      mockPrisma.invitationDesign.findUnique.mockResolvedValue(hasSavedDesign ? { revision: 2, draftConfig } : null);

      mockPrisma.$transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          $queryRaw: mockPrisma.$queryRaw,
          invitationDesign: mockPrisma.invitationDesign,
          eventGallery: { findMany: jest.fn().mockResolvedValue([{ id: 'photo', image_url: 'https://cdn.example/photo.png', display_order: 0 }]) },
          order: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({ ...mockOrder, status: OrderStatus.COMPLETED }),
          },
          manualPaymentVerification: { update: jest.fn() },
          coupon: {
            findUnique: jest.fn().mockResolvedValue({ id: 'coupon-1', is_active: true, expires_at: null, max_uses: null }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
          event: {
            findUniqueOrThrow: jest.fn().mockResolvedValue({
              event_title: mockOrder.event.event_title,
              template: {
                slug: 'classic-royal-wedding', category: 'WEDDING', default_config: {},
                preview_image_url: '/api/v1/templates/assets/classic-royal-wedding.jpg',
              },
            }),
            updateManyAndReturn: jest.fn().mockResolvedValue([{
              cover_draft_url: 'https://cdn.example/cover.png', cover_revision: 1,
              music_draft_url: 'https://cdn.example/track.mp3', music_revision: 2,
              gallery_revision: 3,
            }]),
            update: jest.fn().mockResolvedValue({ ...mockOrder.event, status: EventStatus.PUBLISHED, slug: 'wedding-slug' }),
          },
        };
        return callback(tx);
      });

      const result = await service.completeOrder(orderId, 'admin-1');

      expect(result.order.status).toBe(OrderStatus.COMPLETED);
      expect(result.event?.status).toBe(EventStatus.PUBLISHED);
      if (hasSavedDesign) {
        expect(mockPrisma.invitationDesign.update).toHaveBeenCalledWith({
          where: { eventId }, data: { publishedRevision: 2, publishedConfig: draftConfig },
        });
      } else {
        expect(mockPrisma.invitationDesign.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            eventId, revision: 1, publishedRevision: 1,
            publishedConfig: expect.objectContaining({
              templateSlug: 'classic-royal-wedding', heading: mockOrder.event.event_title,
            }),
          }),
        });
      }
      expect(mockCacheService.invalidatePrefix).toHaveBeenCalled();
    });
  });

  describe('event upgrades', () => {
    const vipPlanId = '55555555-5555-5555-5555-555555555555';
    const basicOrder = {
      id: orderId, pricing_plan_id: planId, plan_max_guests: 150, plan_capabilities: [],
      currency: 'JOD', amount: new Prisma.Decimal('12.25'), pricingPlan: { slug: 'basic-tier' }, upgradeFrom: null,
    };

    beforeEach(() => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: userId, status: EventStatus.PUBLISHED });
      mockPrisma.order.findFirst.mockImplementation(({ where }) => where.status === OrderStatus.COMPLETED ? basicOrder : null);
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: vipPlanId, is_active: true, currency: 'JOD', price: new Prisma.Decimal('35.00'),
        max_guests: 500, capabilities: ['PHOTO_GALLERY'],
      });
    });

    it('quotes the exact difference after the Basic discount and rejects a stale amount', async () => {
      await expect(service.getEventUpgrade(eventId, userId)).resolves.toMatchObject({
        status: 'AVAILABLE', basicPaid: '12.25', vipPrice: '35.00', amountDue: '22.75', targetPlanId: vipPlanId,
      });
      await expect(service.createEventUpgrade(eventId, userId, '20.00')).rejects.toMatchObject({
        response: expect.objectContaining({ error: 'UPGRADE_PRICE_CHANGED' }),
      });
      expect(mockPrisma.order.create).not.toHaveBeenCalled();
    });

    it('activates a zero-difference upgrade with the VIP snapshot', async () => {
      mockPrisma.pricingPlan.findUnique.mockResolvedValue({
        id: vipPlanId, is_active: true, currency: 'JOD', price: new Prisma.Decimal('10'),
        max_guests: 500, capabilities: ['PHOTO_GALLERY'],
      });
      mockPrisma.order.create.mockResolvedValue({ id: 'upgrade-id', status: 'COMPLETED' });
      await expect(service.createEventUpgrade(eventId, userId, '0.00')).resolves.toMatchObject({
        status: 'COMPLETED', orderId: 'upgrade-id', amountDue: '0.00',
      });
      expect(mockPrisma.order.create).toHaveBeenCalledWith({ data: expect.objectContaining({
        upgrade_from_order_id: orderId, pricing_plan_id: vipPlanId, plan_max_guests: 500,
        status: OrderStatus.COMPLETED,
      }) });
      expect(mockPrisma.event.update).not.toHaveBeenCalled();
    });
  });
});
