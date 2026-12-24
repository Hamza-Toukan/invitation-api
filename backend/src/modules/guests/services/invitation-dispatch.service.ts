import {
  BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException,
  OnApplicationBootstrap, OnModuleDestroy, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { EventStatus, GuestStatus, InvitationDispatchStatus, Prisma, UserRole } from '@prisma/client';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { NOTIFICATION_PROVIDER_TOKEN, type NotificationProvider } from '../../../core/notifications/notification-provider.interface';
import { PrismaService } from '../../../prisma/prisma.service';
import { GuestsService } from './guests.service';
import { requirePlanCapability } from '../../billing/plan-policy';
import { DELIVERY_FAILED, DELIVERY_TRANSITIONS, GATEWAY_REJECTED, normalizedWhatsAppPhone, whatsAppDeliveryConfig, type CallbackStatus } from './whatsapp-dispatch';

const guestFields = {
  id: true, guest_name: true, phone_number: true, status: true,
  invitationDispatch: { select: { id: true } },
} as const;

const dispatchFields = {
  id: true, attemptId: true, guestId: true, status: true, queuedAt: true, claimedAt: true,
  updatedAt: true, messageId: true, error: true,
  priorAttempts: {
    orderBy: [{ failedAt: 'desc' }, { id: 'desc' }], take: 10,
    select: { id: true, queuedAt: true, failedAt: true, messageId: true, error: true },
  },
  guest: { select: { guest_name: true } },
} satisfies Prisma.InvitationDispatchSelect;

const confirmedFailures = [GATEWAY_REJECTED, DELIVERY_FAILED];

@Injectable()
export class InvitationDispatchService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InvitationDispatchService.name);
  private timer?: ReturnType<typeof setInterval>;
  private activeTick?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly guests: GuestsService,
    @Inject(NOTIFICATION_PROVIDER_TOKEN) private readonly provider: NotificationProvider,
  ) {}

  onApplicationBootstrap() {
    if (process.env.INVITATION_WHATSAPP_ENABLED !== 'true') return;
    const tick = () => {
      if (this.activeTick) return;
      this.activeTick = this.processQueued()
        .catch(() => this.logger.error('Invitation dispatch processing failed'))
        .finally(() => { this.activeTick = undefined; });
    };
    this.timer = setInterval(tick, 5_000);
    this.timer.unref();
    tick();
  }

  async onModuleDestroy() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.activeTick;
  }

  private config() {
    return whatsAppDeliveryConfig(process.env.INVITATION_WHATSAPP_TEMPLATE);
  }

  private async verifyOpen(eventId: string, userId: string, role: UserRole) {
    const event = await this.guests.verifyEventOwnership(eventId, userId, role);
    const now = new Date();
    if (event.status !== EventStatus.PUBLISHED || event.event_date <= now ||
        (event.expires_at && event.expires_at <= now)) {
      throw new BadRequestException('Invitations can only be sent for a published, upcoming, unexpired event');
    }
    await requirePlanCapability(this.prisma, event, 'MESSAGING');
    return event;
  }

  private validPhone(phone: string | null) {
    return normalizedWhatsAppPhone(phone);
  }

  private eligibility(guest: { status: GuestStatus; phone_number: string | null; invitationDispatch: { id: string } | null }) {
    if (guest.invitationDispatch) return 'ALREADY_QUEUED_OR_ATTEMPTED';
    if (guest.status === GuestStatus.DECLINED || !this.validPhone(guest.phone_number)) return 'INELIGIBLE';
    return 'ELIGIBLE';
  }

  async preview(eventId: string, userId: string, role: UserRole) {
    await this.verifyOpen(eventId, userId, role);
    const guests = await this.prisma.guest.findMany({
      where: { event_id: eventId }, orderBy: [{ guest_name: 'asc' }, { id: 'asc' }], select: guestFields,
    });
    const eligibleGuests = guests.filter(guest => this.eligibility(guest) === 'ELIGIBLE');
    return {
      eligibleGuests: eligibleGuests.map(guest => ({
        guestId: guest.id, guestName: guest.guest_name, phoneNumber: this.validPhone(guest.phone_number)!,
      })),
      alreadyQueuedOrAttempted: guests.filter(guest => this.eligibility(guest) === 'ALREADY_QUEUED_OR_ATTEMPTED').length,
      ineligible: guests.filter(guest => this.eligibility(guest) === 'INELIGIBLE').length,
      sendingConfigured: !!this.config(),
    };
  }

  async enqueue(eventId: string, userId: string, role: UserRole, guestIds?: string[]) {
    await this.verifyOpen(eventId, userId, role);
    if (!this.config()) throw new ServiceUnavailableException('WhatsApp invitation delivery is not configured');
    const ids = guestIds && [...new Set(guestIds.map(id => id.toLowerCase()))];
    const guests = await this.prisma.guest.findMany({
      where: { event_id: eventId, ...(ids ? { id: { in: ids } } : {}) }, select: guestFields,
    });
    if (ids && guests.length !== ids.length) throw new BadRequestException('All selected guests must belong to the event');
    const candidates = guests.filter(guest => this.eligibility(guest) === 'ELIGIBLE');
    const { count } = candidates.length
      ? await this.prisma.invitationDispatch.createMany({
          data: candidates.map(guest => ({ guestId: guest.id })),
          skipDuplicates: true,
        })
      : { count: 0 };
    const ineligible = guests.filter(guest => this.eligibility(guest) === 'INELIGIBLE').length;
    return { queued: count, ineligible, alreadyQueuedOrAttempted: guests.length - ineligible - count };
  }

  async retry(eventId: string, dispatchId: string, requestedAttemptId: string, userId: string, role: UserRole) {
    await this.verifyOpen(eventId, userId, role);
    if (!this.config()) throw new ServiceUnavailableException('WhatsApp invitation delivery is not configured');
    const failedAttemptId = requestedAttemptId.toLowerCase();

    return this.prisma.$transaction(async tx => {
      const dispatch = await tx.invitationDispatch.findFirst({
        where: { id: dispatchId, guest: { event_id: eventId } },
        select: {
          attemptId: true, status: true, error: true, queuedAt: true, updatedAt: true, messageId: true,
          guest: { select: { status: true, phone_number: true } },
        },
      });
      if (!dispatch) throw new NotFoundException('Invitation dispatch not found');
      if (dispatch.attemptId !== failedAttemptId || dispatch.status !== 'FAILED' || !confirmedFailures.includes(dispatch.error ?? '')) {
        throw new ConflictException('Only the current confirmed failed attempt can be retried');
      }
      const { guest } = dispatch;
      if (guest.status === GuestStatus.DECLINED || !this.validPhone(guest.phone_number)) {
        throw new BadRequestException('Guest needs a valid phone and must not have declined');
      }

      const attemptId = randomUUID();
      const claimed = await tx.invitationDispatch.updateMany({
        where: {
          id: dispatchId, attemptId: failedAttemptId, status: 'FAILED', error: { in: confirmedFailures },
          guest: { event_id: eventId, status: { not: GuestStatus.DECLINED }, phone_number: guest.phone_number },
        },
        data: { attemptId, status: 'QUEUED', queuedAt: new Date(), claimedAt: null, messageId: null, error: null },
      });
      if (!claimed.count) throw new ConflictException('Invitation or guest changed. Reload and try again');
      await tx.invitationDispatchAttempt.create({
        data: {
          id: failedAttemptId, dispatchId, queuedAt: dispatch.queuedAt,
          failedAt: dispatch.updatedAt, messageId: dispatch.messageId, error: dispatch.error,
        },
      });
      return { id: dispatchId, attemptId, status: InvitationDispatchStatus.QUEUED };
    });
  }

  async getStatus(eventId: string, userId: string, role: UserRole, page: number, limit: number, status?: InvitationDispatchStatus) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    const where = { guest: { event_id: eventId } } satisfies Prisma.InvitationDispatchWhereInput;
    const [counts, rows, total] = await this.prisma.$transaction([
      this.prisma.invitationDispatch.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.invitationDispatch.findMany({
        where: { ...where, status }, orderBy: [{ queuedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit, take: limit, select: dispatchFields,
      }),
      this.prisma.invitationDispatch.count({ where: { ...where, status } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const totals = Object.fromEntries(Object.values(InvitationDispatchStatus).map(value => [value, 0]));
    for (const count of counts) totals[count.status] = count._count._all;
    return {
      counts: totals,
      dispatches: rows.map(({ guest, ...dispatch }) => ({
        ...dispatch, guestName: guest.guest_name,
        retryable: dispatch.status === 'FAILED' && confirmedFailures.includes(dispatch.error ?? ''),
      })),
      page, limit, total, hasMore: page * limit < total,
    };
  }

  async processQueued() {
    await this.prisma.invitationDispatch.updateMany({
      where: { status: 'SENDING', claimedAt: { lt: new Date(Date.now() - 120_000) } },
      data: { status: 'UNKNOWN', error: 'Sending outcome could not be confirmed' },
    });
    const config = this.config();
    if (!config) return;
    const due = await this.prisma.invitationDispatch.findMany({
      where: { status: 'QUEUED' }, orderBy: [{ queuedAt: 'asc' }, { id: 'asc' }], take: 25, select: { id: true, attemptId: true },
    });
    for (const dispatch of due) {
      if (this.stopping) break;
      try {
        await this.sendOnce(dispatch.id, dispatch.attemptId, config);
      } catch {
        this.logger.error(`Unable to process invitation dispatch ${dispatch.id}`);
      }
    }
  }

  private async sendOnce(id: string, attemptId: string, config: { template: string; base: URL }) {
    const claim = await this.prisma.invitationDispatch.updateMany({
      where: { id, attemptId, status: 'QUEUED' }, data: { status: 'SENDING', claimedAt: new Date() },
    });
    if (!claim.count) return;

    const now = new Date();
    const dispatch = await this.prisma.invitationDispatch.findFirst({
      where: {
        id, attemptId, status: 'SENDING', guest: {
          status: { not: GuestStatus.DECLINED },
          event: { status: EventStatus.PUBLISHED, event_date: { gt: now }, OR: [{ expires_at: null }, { expires_at: { gt: now } }] },
        },
      },
      select: { guest: { select: {
        guest_name: true, phone_number: true, invitation_token: true,
        event: { select: { event_title: true } },
      } } },
    });
    const phone = this.validPhone(dispatch?.guest.phone_number ?? null);
    let update: Prisma.InvitationDispatchUpdateManyMutationInput = {
      status: 'SKIPPED', error: 'Guest or event is no longer eligible for delivery',
    };

    if (dispatch && phone) {
      const guest = dispatch.guest;
      const invitationUrl = new URL(`/invite/${encodeURIComponent(guest.invitation_token)}`, config.base).href;
      try {
        const sent = await this.provider.sendWhatsApp(phone, config.template, {
          guestName: guest.guest_name, eventTitle: guest.event.event_title, invitationUrl,
        }, attemptId);
        update = sent.success
          ? { status: 'SENT', messageId: sent.messageId, error: null }
          : { status: 'FAILED', error: GATEWAY_REJECTED };
      } catch {
        update = { status: 'UNKNOWN', error: 'Sending outcome could not be confirmed' };
      }
    }
    // A delivery callback can arrive before the synchronous provider response.
    await this.prisma.invitationDispatch.updateMany({ where: { id, attemptId, status: 'SENDING' }, data: update });
  }

  async applyDeliveryStatus(authorization: string | undefined, dispatchId: string, status: CallbackStatus, messageId?: string) {
    const secret = process.env.INVITATION_WHATSAPP_WEBHOOK_TOKEN;
    if (!secret) throw new ServiceUnavailableException('Invitation status callback is not configured');
    const expected = Buffer.from(`Bearer ${secret}`);
    const actual = Buffer.from(authorization ?? '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException('Invalid callback credentials');

    const updated = await this.prisma.invitationDispatch.updateMany({
      where: {
        attemptId: dispatchId, status: { in: DELIVERY_TRANSITIONS[status] },
        ...(status === 'FAILED' ? { OR: [{ error: null }, { error: { not: DELIVERY_FAILED } }] } : {}),
      },
      data: { status, messageId, error: status === 'FAILED' ? DELIVERY_FAILED : null },
    });
    if (!updated.count) {
      const existing = await this.prisma.invitationDispatch.findUnique({ where: { attemptId: dispatchId }, select: { id: true } });
      if (!existing && !await this.prisma.invitationDispatchAttempt.findUnique({ where: { id: dispatchId }, select: { id: true } })) {
        throw new NotFoundException('Invitation dispatch not found');
      }
    }
  }
}
