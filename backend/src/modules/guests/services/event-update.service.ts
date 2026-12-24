import {
  BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException,
  OnApplicationBootstrap, OnModuleDestroy, ServiceUnavailableException,
} from '@nestjs/common';
import { EventStatus, EventUpdateAudience, EventUpdateKind, GuestStatus, InvitationDispatchStatus, Prisma, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { PrismaService } from '../../../prisma/prisma.service';
import { NOTIFICATION_PROVIDER_TOKEN, type NotificationProvider } from '../../../core/notifications/notification-provider.interface';
import { lockPlanEvent, requirePlanCapability } from '../../billing/plan-policy';
import { GuestsService } from './guests.service';
import {
  DELIVERY_FAILED, DELIVERY_TRANSITIONS, eventUpdateDeliveryConfig, normalizedWhatsAppPhone,
  selectEventUpdateRecipients, UNKNOWN_OUTCOME, type CallbackStatus,
} from './whatsapp-dispatch';

const PREVIEW_TTL = 30 * 60_000;
const changeFields = {
  id: true, revision: true, kind: true, notice: true, eventTitle: true, eventDate: true, locationName: true, locationUrl: true,
  dateChanged: true, locationChanged: true, createdAt: true, audience: true, confirmedAt: true, queuedCount: true,
} satisfies Prisma.EventScheduleChangeSelect;

type ChangeDetails = Prisma.EventScheduleChangeGetPayload<{ select: typeof changeFields }>;
type OpenEvent = { status: EventStatus; event_date: Date; expires_at: Date | null };

function isUpcoming(event: OpenEvent, now: Date) {
  return event.status === EventStatus.PUBLISHED && event.event_date > now && (!event.expires_at || event.expires_at > now);
}

function matchesAudience(status: GuestStatus, audience: EventUpdateAudience | null) {
  return status === GuestStatus.ACCEPTED || (audience === EventUpdateAudience.NON_DECLINED && status === GuestStatus.PENDING);
}

function updateText(change: ChangeDetails) {
  if (change.kind === 'CANCELLATION') return change.notice ?? 'تم إلغاء المناسبة.';
  const details: string[] = [];
  if (change.dateChanged) details.push(`الموعد الجديد: ${change.eventDate.toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  if (change.locationChanged) {
    const location = [change.locationName, change.locationUrl].filter(Boolean).join(' ');
    details.push(location ? `المكان المحدّث: ${location}` : 'تم تحديث معلومات المكان. راجع رابط الدعوة للاطّلاع على التفاصيل.');
  }
  return details.join(' | ');
}

@Injectable()
export class EventUpdateService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EventUpdateService.name);
  private timer?: ReturnType<typeof setInterval>;
  private activeTick?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly guests: GuestsService,
    @Inject(NOTIFICATION_PROVIDER_TOKEN) private readonly provider: NotificationProvider,
  ) {}

  onApplicationBootstrap() {
    if (process.env.INVITATION_WHATSAPP_ENABLED !== 'true' ||
        (!process.env.EVENT_UPDATE_WHATSAPP_TEMPLATE && !process.env.EVENT_CANCELLATION_WHATSAPP_TEMPLATE)) return;
    const tick = () => {
      if (this.activeTick) return;
      this.activeTick = this.processQueued()
        .catch(() => this.logger.error('Event update processing failed'))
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

  async list(eventId: string, userId: string, role: UserRole, page: number, limit: number) {
    const event = await this.guests.verifyEventOwnership(eventId, userId, role);
    const where = { eventId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.eventScheduleChange.findMany({
        where, select: changeFields, orderBy: { revision: 'desc' }, skip: (page - 1) * limit, take: limit,
      }),
      this.prisma.eventScheduleChange.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return {
      changes: rows.map(change => ({ ...change, isCurrent: change.revision === event.schedule_revision })),
      page, limit, total, hasMore: page * limit < total,
    };
  }

  async status(eventId: string, changeId: string, userId: string, role: UserRole, page: number, limit: number, status?: InvitationDispatchStatus) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    return this.prisma.$transaction(async tx => {
      const change = await tx.eventScheduleChange.findFirst({
        where: { id: changeId, eventId }, select: { ...changeFields, event: { select: { schedule_revision: true } } },
      });
      if (!change) throw new NotFoundException('Event schedule change not found');
      const where = { changeId };
      const groups = await tx.eventUpdateDelivery.groupBy({ where, by: ['status'], _count: { _all: true } });
      const deliveries = await tx.eventUpdateDelivery.findMany({
        where: { ...where, status },
        select: { id: true, guestId: true, guestName: true, status: true, updatedAt: true, error: true, messageId: true },
        orderBy: { id: 'asc' }, skip: (page - 1) * limit, take: limit,
      });
      const counts = Object.fromEntries(Object.values(InvitationDispatchStatus).map(key => [key, 0]));
      for (const group of groups) counts[group.status] = group._count._all;
      const total = status ? counts[status] : groups.reduce((sum, group) => sum + group._count._all, 0);
      const { event, ...details } = change;
      return {
        change: { ...details, isCurrent: change.revision === event.schedule_revision },
        counts, deliveries, page, limit, total, hasMore: page * limit < total,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  private async getChange(tx: Prisma.TransactionClient, eventId: string, changeId: string) {
    const change = await tx.eventScheduleChange.findFirst({ where: { id: changeId, eventId }, include: { event: true } });
    if (!change) throw new NotFoundException('Event schedule change not found');
    return change;
  }

  private async assertCurrent(tx: Prisma.TransactionClient, change: Awaited<ReturnType<EventUpdateService['getChange']>>) {
    const event = change.event;
    if (event.schedule_revision !== change.revision) throw new ConflictException('A newer schedule change is available');
    if (!isUpcoming(event, new Date())) throw new BadRequestException('Event updates require a published, upcoming, unexpired event');
    await requirePlanCapability(tx, event, 'MESSAGING');
  }

  async preview(eventId: string, changeId: string, userId: string, role: UserRole, audience: EventUpdateAudience) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const change = await this.getChange(tx, eventId, changeId);
      if (change.confirmedAt) throw new ConflictException('This schedule change was already confirmed');
      await this.assertCurrent(tx, change);
      const selection = await selectEventUpdateRecipients(tx, eventId, audience);
      const previewId = selection.recipients.length ? randomUUID() : null;
      const expiresAt = previewId ? new Date(Date.now() + PREVIEW_TTL) : null;
      await tx.eventScheduleChange.update({
        where: { id: changeId },
        data: {
          previewId, previewExpiresAt: expiresAt, audience,
          previewRecipients: previewId ? selection.recipients : Prisma.DbNull,
        },
      });
      return {
        changeId, previewId, expiresAt, audience, ...selection,
        updateText: updateText(change), sendingConfigured: !!eventUpdateDeliveryConfig('SCHEDULE_CHANGE'),
      };
    });
  }

  async confirm(eventId: string, changeId: string, userId: string, role: UserRole, previewId: string) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const change = await this.getChange(tx, eventId, changeId);
      if (change.previewId !== previewId.toLowerCase()) throw new ConflictException('Preview is stale. Preview the notification again');
      if (change.confirmedAt) return { changeId, confirmedAt: change.confirmedAt, queued: change.queuedCount };
      if (!change.audience || !change.previewExpiresAt || change.previewExpiresAt <= new Date()) {
        throw new ConflictException('Preview expired. Preview the notification again');
      }
      await this.assertCurrent(tx, change);
      if (!eventUpdateDeliveryConfig('SCHEDULE_CHANGE')) throw new ServiceUnavailableException('WhatsApp delivery for schedule changes is not configured');
      const { recipients } = await selectEventUpdateRecipients(tx, eventId, change.audience);
      if (!isDeepStrictEqual(recipients, change.previewRecipients)) {
        throw new ConflictException({ message: 'Recipients changed. Preview the notification again.', error: 'EVENT_UPDATE_PREVIEW_STALE' });
      }
      const { count } = await tx.eventUpdateDelivery.createMany({ data: recipients.map(recipient => ({ ...recipient, changeId })) });
      const confirmedAt = new Date();
      await tx.eventScheduleChange.update({
        where: { id: changeId }, data: { confirmedAt, queuedCount: count, previewRecipients: Prisma.DbNull },
      });
      return { changeId, confirmedAt, queued: count };
    });
  }

  async processQueued() {
    await this.prisma.eventUpdateDelivery.updateMany({
      where: { status: 'SENDING', claimedAt: { lt: new Date(Date.now() - 120_000) } },
      data: { status: 'UNKNOWN', error: UNKNOWN_OUTCOME },
    });
    const configs = {
      SCHEDULE_CHANGE: eventUpdateDeliveryConfig('SCHEDULE_CHANGE'),
      CANCELLATION: eventUpdateDeliveryConfig('CANCELLATION'),
    };
    const enabled = Object.values(EventUpdateKind).filter(kind => configs[kind]);
    if (!enabled.length) return;
    const rows = await this.prisma.eventUpdateDelivery.findMany({
      where: { status: 'QUEUED', change: { kind: { in: enabled } } },
      orderBy: [{ queuedAt: 'asc' }, { id: 'asc' }], take: 25, select: { id: true, change: { select: { kind: true } } },
    });
    for (const { id, change } of rows) {
      if (this.stopping) break;
      try {
        const config = configs[change.kind];
        if (config) await this.sendOnce(id, config);
      } catch {
        this.logger.error(`Unable to process event update delivery ${id}`);
      }
    }
  }

  private async sendOnce(id: string, config: { template: string; base: URL }) {
    const claimed = await this.prisma.eventUpdateDelivery.updateMany({
      where: { id, status: 'QUEUED' }, data: { status: 'SENDING', claimedAt: new Date() },
    });
    if (!claimed.count) return;
    const delivery = await this.prisma.eventUpdateDelivery.findUnique({
      where: { id }, include: { change: { select: { ...changeFields, event: true } } },
    });
    if (!delivery) return;
    const { change } = delivery;
    const event = change.event;
    const now = new Date();
    const guest = await this.prisma.guest.findFirst({
      where: {
        id: delivery.guestId, event_id: event.id,
        event: change.kind === 'CANCELLATION'
          ? { schedule_revision: change.revision, status: EventStatus.CANCELLED }
          : {
              schedule_revision: change.revision, status: EventStatus.PUBLISHED, event_date: { gt: now },
              OR: [{ expires_at: null }, { expires_at: { gt: now } }],
            },
      },
      select: { status: true, phone_number: true, invitation_token: true },
    });
    let result: Prisma.EventUpdateDeliveryUpdateManyMutationInput = {
      status: 'SKIPPED', error: 'Schedule change or recipient is no longer current',
    };
    if (guest && matchesAudience(guest.status, change.audience) && normalizedWhatsAppPhone(guest.phone_number) === delivery.phoneNumber) {
      const invitationUrl = new URL(`/invite/${encodeURIComponent(guest.invitation_token)}`, config.base).href;
      try {
        const sent = await this.provider.sendWhatsApp(delivery.phoneNumber, config.template, {
          guestName: delivery.guestName, eventTitle: change.eventTitle, updateText: updateText(change), invitationUrl,
        }, id);
        result = sent.success
          ? { status: 'SENT', messageId: sent.messageId, error: null }
          : { status: 'FAILED', error: 'Gateway explicitly rejected the event update' };
      } catch {
        result = { status: 'UNKNOWN', error: UNKNOWN_OUTCOME };
      }
    }
    await this.prisma.eventUpdateDelivery.updateMany({ where: { id, status: 'SENDING' }, data: result });
  }

  // The existing gateway controller authenticates the request before routing it here.
  async applyDeliveryStatus(id: string, status: CallbackStatus, messageId?: string) {
    const updated = await this.prisma.eventUpdateDelivery.updateMany({
      where: {
        id, status: { in: DELIVERY_TRANSITIONS[status] },
        ...(status === 'FAILED' ? { OR: [{ error: null }, { error: { not: DELIVERY_FAILED } }] } : {}),
      },
      data: { status, messageId, error: status === 'FAILED' ? DELIVERY_FAILED : null },
    });
    if (!updated.count && !await this.prisma.eventUpdateDelivery.findUnique({ where: { id }, select: { id: true } })) {
      throw new NotFoundException('WhatsApp dispatch not found');
    }
  }
}
