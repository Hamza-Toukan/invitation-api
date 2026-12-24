import { NotFoundException, BadRequestException } from '@nestjs/common';
import { GuestStatus } from '@prisma/client';
import { RsvpService } from './rsvp.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../core/cache/cache.service';

describe('RsvpService', () => {
  let service: RsvpService;
  let mockPrisma: {
    guest: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    guestWish: {
      create: jest.Mock;
      findMany: jest.Mock;
    };
    rsvpQuestion: { findMany: jest.Mock };
    rsvpAnswer: { findMany: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  let mockCacheService: {
    delete: jest.Mock;
    invalidatePrefix: jest.Mock;
  };

  const token = 'inv_1234567890abcdef';

  beforeEach(() => {
    mockPrisma = {
      guest: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      guestWish: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
      rsvpQuestion: { findMany: jest.fn().mockResolvedValue([]) },
      rsvpAnswer: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-1' }]),
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    mockCacheService = {
      delete: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    };

    service = new RsvpService(
      mockPrisma as unknown as PrismaService,
      mockCacheService as unknown as CacheService,
    );
  });

  describe('getInvitationByToken', () => {
    it('should throw NotFoundException if token does not exist', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue(null);
      await expect(service.getInvitationByToken('invalid_token')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('keeps a cancelled invitation readable after expiry and closes replies', async () => {
      const cancelledAt = new Date('2027-01-05T12:00:00Z');
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1', status: GuestStatus.ACCEPTED,
        event: {
          status: 'CANCELLED', expires_at: new Date(0),
          cancellation: { confirmedAt: cancelledAt, message: 'تم إلغاء المناسبة.' },
          gallery: [], template: { slug: 'wedding' },
        },
      });
      await expect(service.getInvitationByToken(token)).resolves.toMatchObject({
        guest: { status: GuestStatus.ACCEPTED },
        event: { status: 'CANCELLED', rsvpOpen: false, cancellation: { cancelledAt, message: 'تم إلغاء المناسبة.' } },
      });
      await expect(service.submitRsvp(token, { status: GuestStatus.DECLINED })).rejects.toMatchObject({
        response: expect.objectContaining({ error: 'EVENT_CANCELLED' }),
      });
      expect(mockPrisma.guest.update).not.toHaveBeenCalled();
    });

    it('should return guest and event invitation details', async () => {
      const mockRecord = {
        id: 'guest-1',
        guest_name: 'Sarah',
        status: GuestStatus.PENDING,
        companions_allowed: 2,
        companions_confirmed: 0,
        notes: 'Table 5',
        event: {
          id: 'event-1',
          status: 'PUBLISHED',
          event_title: 'Wedding of Sarah & Zaid',
          event_date: new Date('2026-11-20'),
          location_name: 'Four Seasons Amman',
          template: {
            slug: 'classic-royal-wedding',
            category: 'WEDDING',
            default_config: { primaryColor: '#D4AF37' },
          },
          gallery: [],
        },
      };

      mockPrisma.guest.findUnique.mockResolvedValue(mockRecord);

      const result = await service.getInvitationByToken(token);
      expect(result.guest.name).toBe('Sarah');
      expect(result.event.title).toBe('Wedding of Sarah & Zaid');
      expect(result.event.template.slug).toBe('classic-royal-wedding');
    });

    it.each([
      [null, null, 'https://media.example/default.mp3'],
      [null, 1, null],
      ['https://media.example/custom.mp3', 1, 'https://media.example/custom.mp3'],
    ])('respects the published music choice %s at revision %s', async (musicUrl, revision, expected) => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        event: {
          status: 'PUBLISHED', template: { slug: 'classic-royal-wedding' },
          music_url: musicUrl, music_published_revision: revision,
          invitationDesign: {
            publishedConfig: {
              sections: ['COVER'],
              templateMusicUrl: 'https://media.example/default.mp3',
              templateCoverImageUrl: 'https://media.example/default.jpg',
            },
          },
        },
      });
      await expect(service.getInvitationByToken(token)).resolves.toMatchObject({
        event: { musicUrl: expected, coverImageUrl: 'https://media.example/default.jpg' },
      });
    });
  });

  describe('submitRsvp', () => {
    it('rejects both a new reply and a changed reply after the deadline', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1', status: GuestStatus.PENDING,
        event: { status: 'PUBLISHED', expires_at: null, rsvp_reply_deadline: new Date(0) },
      });
      await expect(service.submitRsvp(token, { status: GuestStatus.ACCEPTED })).rejects.toThrow('deadline has passed');
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1', status: GuestStatus.ACCEPTED,
        event: { status: 'PUBLISHED', expires_at: null, rsvp_reply_deadline: new Date(0) },
      });
      await expect(service.submitRsvp(token, { status: GuestStatus.DECLINED })).rejects.toThrow('deadline has passed');
      expect(mockPrisma.guest.update).not.toHaveBeenCalled();
    });

    it('rejects RSVP for an unpublished invitation', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1', event: { status: 'DRAFT', expires_at: null },
      });
      await expect(service.submitRsvp(token, { status: GuestStatus.ACCEPTED }))
        .rejects.toThrow(NotFoundException);
      expect(mockPrisma.guest.update).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if confirmed companions exceed allowed', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1',
        companions_allowed: 1,
        event: { status: 'PUBLISHED', expires_at: null },
      });

      await expect(
        service.submitRsvp(token, {
          status: GuestStatus.ACCEPTED,
          companionsConfirmed: 3,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should update guest status and invalidate cache', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1',
        event_id: 'event-1',
        companions_allowed: 2,
        notes: null,
        event: { status: 'PUBLISHED', expires_at: null },
      });

      mockPrisma.guest.update.mockResolvedValue({
        id: 'guest-1',
        guest_name: 'Sarah',
        status: GuestStatus.ACCEPTED,
        companions_confirmed: 2,
      });

      const res = await service.submitRsvp(token, {
        status: GuestStatus.ACCEPTED,
        companionsConfirmed: 2,
        notes: 'Vegetarian meals please',
      });

      expect(res.guest.status).toBe(GuestStatus.ACCEPTED);
      expect(mockCacheService.delete).toHaveBeenCalledWith(`invitation:token:${token}`);
      expect(mockCacheService.invalidatePrefix).toHaveBeenCalledWith('event:rsvp:event-1');
    });
  });

  describe('submitWish', () => {
    it('rejects wishes for an expired invitation', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1', event: { status: 'PUBLISHED', expires_at: new Date('2020-01-01') },
      });
      await expect(service.submitWish(token, { authorName: 'Sarah', message: 'Hello' }))
        .rejects.toThrow(NotFoundException);
      expect(mockPrisma.guestWish.create).not.toHaveBeenCalled();
    });

    it('should create guest wish in guestbook', async () => {
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1',
        event_id: 'event-1',
        event: { status: 'PUBLISHED', expires_at: null },
      });

      mockPrisma.guestWish.create.mockResolvedValue({
        id: 'wish-1',
        author_name: 'Uncle Tariq',
        message: 'Mabrouk!',
        createdAt: new Date(),
      });

      const res = await service.submitWish(token, {
        authorName: 'Uncle Tariq',
        message: 'Mabrouk!',
      });

      expect(res.wish.authorName).toBe('Uncle Tariq');
      expect(mockPrisma.guestWish.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          event_id: 'event-1',
          guest_id: 'guest-1',
          author_name: 'Uncle Tariq',
        }),
      });
    });
  });
});
