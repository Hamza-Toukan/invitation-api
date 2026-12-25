import { Injectable } from '@nestjs/common';
import { GuestStatus, InvitationDispatchStatus, Prisma, type UserRole } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { readEventPlan } from '../../billing/plan-policy';
import { GuestFollowUpCategory as Category, InvitationFollowUpReason as Reason, type QueryGuestFollowUpDto } from '../dto/guest-follow-up.dto';
import { GuestsService } from './guests.service';
import { isInvitationDispatchOpen, isRetryableInvitationFailure, normalizedWhatsAppPhone, whatsAppDeliveryConfig } from './whatsapp-dispatch';

const guestFields = {
  id: true, guest_name: true, phone_number: true, status: true, table_id: true, companions_confirmed: true,
  invitationDispatch: { select: { id: true, attemptId: true, status: true, error: true, updatedAt: true } },
} satisfies Prisma.GuestSelect;

const deliveryReasons: Partial<Record<InvitationDispatchStatus, Reason>> = {
  FAILED: Reason.FAILED,
  UNKNOWN: Reason.UNKNOWN,
  SKIPPED: Reason.SKIPPED,
};

function followUpGuest(guest: Prisma.GuestGetPayload<{ select: typeof guestFields }>, sendingAvailable: boolean) {
  const { invitationDispatch: dispatch } = guest;
  const hasValidPhone = Boolean(normalizedWhatsAppPhone(guest.phone_number));
  const invitationReasons: Reason[] = [];
  const deliveryProblem = dispatch && deliveryReasons[dispatch.status];
  const needsFirstSend = !dispatch && guest.status === GuestStatus.PENDING;
  if (guest.status !== GuestStatus.DECLINED && (needsFirstSend || deliveryProblem)) {
    if (!hasValidPhone) invitationReasons.push(Reason.INVALID_OR_MISSING_PHONE);
    if (deliveryProblem) invitationReasons.push(deliveryProblem);
    if (needsFirstSend && hasValidPhone) invitationReasons.push(Reason.NOT_QUEUED);
  }

  return {
    guestId: guest.id,
    guestName: guest.guest_name,
    phoneNumber: guest.phone_number,
    rsvpStatus: guest.status,
    tableId: guest.table_id,
    seatsNeeded: 1 + guest.companions_confirmed,
    invitationReasons,
    dispatch: dispatch ? {
      id: dispatch.id, attemptId: dispatch.attemptId, status: dispatch.status, updatedAt: dispatch.updatedAt,
      retryable: sendingAvailable && hasValidPhone && guest.status !== GuestStatus.DECLINED && isRetryableInvitationFailure(dispatch),
    } : null,
  };
}

@Injectable()
export class GuestFollowUpService {
  constructor(private readonly prisma: PrismaService, private readonly guests: GuestsService) {}

  async get(eventId: string, userId: string, role: UserRole, query: QueryGuestFollowUpDto) {
    const { rows, tableSeatingInUse, whatsappSendingAvailable } = await this.prisma.$transaction(async tx => {
      const event = await this.guests.verifyEventOwnership(eventId, userId, role, tx);
      const tables = await tx.eventTable.findFirst({ where: { event_id: event.id }, select: { id: true } });
      const plan = await readEventPlan(tx, event);
      const rows = await tx.guest.findMany({
        where: { event_id: event.id }, select: guestFields, orderBy: [{ guest_name: 'asc' }, { id: 'asc' }],
      });
      return {
        rows,
        tableSeatingInUse: tables !== null,
        whatsappSendingAvailable: isInvitationDispatchOpen(event) && plan.capabilities.includes('MESSAGING') &&
          Boolean(whatsAppDeliveryConfig(process.env.INVITATION_WHATSAPP_TEMPLATE)),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const guests = rows.map(row => followUpGuest(row, whatsappSendingAvailable));
    const buckets = {
      [Category.INVITATION_FOLLOW_UP]: guests.filter(guest => guest.invitationReasons.length > 0),
      [Category.AWAITING_RSVP]: guests.filter(guest => guest.rsvpStatus === GuestStatus.PENDING),
      [Category.UNASSIGNED_TABLE]: tableSeatingInUse
        ? guests.filter(guest => guest.rsvpStatus === GuestStatus.ACCEPTED && guest.tableId === null)
        : [],
    };

    const search = query.search?.toLowerCase() ?? '';
    const phoneSearch = /^[\d+\s()-]+$/.test(search) ? search.replace(/\D/g, '') : '';
    const normalizedSearch = phoneSearch ? normalizedWhatsAppPhone(search) : null;
    const { page, limit, category, rsvpStatus, dispatchStatus } = query;
    const start = (page - 1) * limit;
    const groups = (category ? [category] : Object.values(Category)).map(group => {
      const matches = buckets[group].filter(guest => {
        if (rsvpStatus && guest.rsvpStatus !== rsvpStatus) return false;
        if (dispatchStatus && (guest.dispatch?.status ?? 'NOT_QUEUED') !== dispatchStatus) return false;
        if (!search || guest.guestName.toLowerCase().includes(search)) return true;
        if (!phoneSearch || !guest.phoneNumber) return false;
        const phone = normalizedWhatsAppPhone(guest.phoneNumber);
        return (normalizedSearch !== null && phone === normalizedSearch) ||
          (phone ?? guest.phoneNumber).replace(/\D/g, '').includes(phoneSearch);
      });
      return {
        category: group, guests: matches.slice(start, start + limit), total: matches.length,
        hasMore: start + limit < matches.length,
      };
    });
    return {
      counts: {
        invitationFollowUp: buckets[Category.INVITATION_FOLLOW_UP].length,
        awaitingRsvp: buckets[Category.AWAITING_RSVP].length,
        unassignedTables: buckets[Category.UNASSIGNED_TABLE].length,
      },
      groups, page, limit, tableSeatingInUse, whatsappSendingAvailable,
    };
  }
}
