import { ForbiddenException } from '@nestjs/common';
import { EventStatus, GuestStatus, InvitationDispatchStatus, UserRole } from '@prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import { GuestFollowUpCategory as Category } from '../dto/guest-follow-up.dto';
import { GuestFollowUpService } from './guest-follow-up.service';
import type { GuestsService } from './guests.service';

describe('GuestFollowUpService', () => {
  const tx = {
    eventTable: { findFirst: jest.fn() },
    guest: { findMany: jest.fn() },
    order: { findFirst: jest.fn() },
  };
  const prisma = { $transaction: jest.fn(callback => callback(tx)) };
  const guests = { verifyEventOwnership: jest.fn() };
  const service = new GuestFollowUpService(prisma as unknown as PrismaService, guests as unknown as GuestsService);
  const eventId = 'event-id';
  const userId = 'host-id';

  beforeEach(() => {
    jest.clearAllMocks();
    guests.verifyEventOwnership.mockResolvedValue({
      id: eventId, status: EventStatus.DRAFT, event_date: new Date(Date.now() + 86400000), expires_at: null,
    });
    tx.eventTable.findFirst.mockResolvedValue({ id: 'table-id' });
    tx.order.findFirst.mockResolvedValue(null);
    const guest = {
      phone_number: '+962791234567', status: GuestStatus.PENDING, table_id: null,
      invitationDispatch: null, companions_confirmed: 0,
    };
    tx.guest.findMany.mockResolvedValue([
      { ...guest, id: 'a', guest_name: 'Ala' },
      { ...guest, id: 'b', guest_name: 'Bashar', phone_number: null },
      { ...guest, id: 'c', guest_name: 'Celine', status: GuestStatus.ACCEPTED, companions_confirmed: 2 },
      { ...guest, id: 'd', guest_name: 'Dana', status: GuestStatus.DECLINED, phone_number: null },
      { ...guest, id: 'e', guest_name: 'Elias', invitationDispatch: {
        id: 'dispatch-id', attemptId: 'attempt-id', status: InvitationDispatchStatus.UNKNOWN, error: null, updatedAt: new Date(),
      } },
    ]);
  });

  it('preserves event totals when filtering and paging each group', async () => {
    const result = await service.get(eventId, userId, UserRole.HOST, {
      category: Category.INVITATION_FOLLOW_UP, dispatchStatus: 'NOT_QUEUED', page: 2, limit: 1,
    });

    expect(result.counts).toEqual({ invitationFollowUp: 3, awaitingRsvp: 3, unassignedTables: 1 });
    expect(result.groups).toMatchObject([{
      category: Category.INVITATION_FOLLOW_UP, total: 2, hasMore: false,
      guests: [{ guestId: 'b', invitationReasons: ['INVALID_OR_MISSING_PHONE'], dispatch: null }],
    }]);
  });

  it('matches a Jordanian local number to its international form and does not offer retries for unknown delivery', async () => {
    const result = await service.get(eventId, userId, UserRole.HOST, {
      search: '079 123 4567', page: 1, limit: 20,
    });
    expect(result.groups).toMatchObject([
      { category: Category.INVITATION_FOLLOW_UP, guests: [{ guestId: 'a' }, { guestId: 'e', dispatch: { retryable: false } }] },
      { category: Category.AWAITING_RSVP, guests: [{ guestId: 'a' }, { guestId: 'e' }] },
      { category: Category.UNASSIGNED_TABLE, guests: [{ guestId: 'c', seatsNeeded: 3 }] },
    ]);
    expect(result.whatsappSendingAvailable).toBe(false);
  });

  it('only reports missing table assignments when the event uses tables', async () => {
    tx.eventTable.findFirst.mockResolvedValue(null);
    const result = await service.get(eventId, userId, UserRole.HOST, {
      category: Category.UNASSIGNED_TABLE, page: 1, limit: 20,
    });
    expect(result.tableSeatingInUse).toBe(false);
    expect(result.counts.unassignedTables).toBe(0);
    expect(result.groups).toEqual([{ category: Category.UNASSIGNED_TABLE, guests: [], total: 0, hasMore: false }]);
  });

  it('checks event ownership before querying guests or tables', async () => {
    guests.verifyEventOwnership.mockRejectedValue(new ForbiddenException());
    await expect(service.get(eventId, 'other-user', UserRole.HOST, { page: 1, limit: 20 })).rejects.toThrow(ForbiddenException);
    expect(tx.guest.findMany).not.toHaveBeenCalled();
    expect(tx.eventTable.findFirst).not.toHaveBeenCalled();
  });
});
