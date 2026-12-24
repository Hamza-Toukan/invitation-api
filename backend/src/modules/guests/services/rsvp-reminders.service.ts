import {
  BadRequestException, ConflictException, Inject, Injectable, Logger,
  NotFoundException, OnApplicationBootstrap, OnModuleDestroy,
} from '@nestjs/common';
import {
  EventStatus, GuestStatus, NotificationChannel, Prisma, RsvpReminder,
  RsvpReminderAttemptStatus, RsvpReminderKind, RsvpReminderStatus, UserRole,
} from '@prisma/client';
import { NOTIFICATION_PROVIDER_TOKEN, type NotificationProvider } from '../../../core/notifications/notification-provider.interface';
import { PrismaService } from '../../../prisma/prisma.service';
import { normalizePhoneNumber } from '../../auth/utils/phone.util';
import { GuestsService } from './guests.service';
import { lockPlanEvent, requirePlanCapability } from '../../billing/plan-policy';

@Injectable()
export class RsvpRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RsvpRemindersService.name);
  private timer?: ReturnType<typeof setInterval>;
  private activeTick?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly guests: GuestsService,
    @Inject(NOTIFICATION_PROVIDER_TOKEN) private readonly provider: NotificationProvider,
  ) {}

  onApplicationBootstrap() {
    if (process.env.RSVP_REMINDERS_ENABLED !== 'true') return;
    const tick = () => {
      if (this.activeTick) return;
      this.activeTick = this.processDue()
        .catch(() => this.logger.error('RSVP reminder processing failed'))
        .finally(() => { this.activeTick = undefined; });
    };
    this.timer = setInterval(tick, 15_000);
    this.timer.unref();
    tick();
  }

  async onModuleDestroy() {
    this.stopping = true;
    clearInterval(this.timer);
    this.timer = undefined;
    await this.activeTick;
  }

  async getDeadline(eventId: string, userId: string, role: UserRole) {
    const event = await this.guests.verifyEventOwnership(eventId, userId, role);
    return { deadline: event.rsvp_reply_deadline };
  }

  async setDeadline(eventId: string, userId: string, role: UserRole, deadline: Date | null) {
    const event = await this.guests.verifyEventOwnership(eventId, userId, role);
    if (deadline && (!Number.isFinite(deadline.getTime()) || deadline <= new Date() ||
        deadline > event.event_date || (event.expires_at && deadline > event.expires_at))) {
      throw new BadRequestException('RSVP deadline must be in the future and no later than the event or its expiry');
    }
    const updated = await this.prisma.event.update({
      where: { id: eventId },
      data: { rsvp_reply_deadline: deadline },
      select: { rsvp_reply_deadline: true },
    });
    return { deadline: updated.rsvp_reply_deadline };
  }

  async schedule(eventId: string, userId: string, role: UserRole, sendAt: Date, channel: NotificationChannel, kind: RsvpReminderKind = 'RSVP', questionId: string | null = null) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    if (kind === 'QUESTION') await this.requireActiveQuestion(eventId, questionId);
    try {
      const reminder = await this.prisma.$transaction(async tx => {
        await lockPlanEvent(tx, eventId);
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
        if (event.status !== EventStatus.PUBLISHED || !Number.isFinite(sendAt.getTime()) ||
            sendAt <= new Date() || sendAt >= event.event_date ||
            (event.expires_at && sendAt >= event.expires_at)) {
          throw new BadRequestException('Schedule a future time before the published event and its expiry');
        }
        if (kind !== 'PRE_EVENT' && event.rsvp_reply_deadline && sendAt >= event.rsvp_reply_deadline) {
          throw new BadRequestException('RSVP reminders must be scheduled before the reply deadline');
        }
        await requirePlanCapability(tx, event, 'MESSAGING');
        return tx.rsvpReminder.create({ data: { eventId, sendAt, channel, kind, questionId } });
      });
      return this.withCounts(reminder);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(kind === 'QUESTION'
          ? 'A reminder already exists for this RSVP question'
          : 'A reminder of this type already exists for this event');
      }
      throw error;
    }
  }

  async get(eventId: string, userId: string, role: UserRole, kind: RsvpReminderKind = 'RSVP', questionId: string | null = null) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    const reminder = await this.prisma.rsvpReminder.findFirst({ where: { eventId, kind, questionId } });
    if (!reminder) throw new NotFoundException('Reminder not found');
    return this.withCounts(reminder);
  }

  async cancel(eventId: string, userId: string, role: UserRole, kind: RsvpReminderKind = 'RSVP', questionId: string | null = null) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    const reminder = await this.prisma.rsvpReminder.findFirst({ where: { eventId, kind, questionId } });
    if (!reminder) throw new NotFoundException('Reminder not found');
    const removed = await this.prisma.rsvpReminder.deleteMany({
      where: { id: reminder.id, status: RsvpReminderStatus.SCHEDULED },
    });
    if (!removed.count) throw new ConflictException('Only a scheduled reminder can be cancelled');
  }

  private async requireActiveQuestion(eventId: string, questionId: string | null) {
    if (!questionId) throw new BadRequestException('Question ID is required');
    const question = await this.prisma.rsvpQuestion.findFirst({
      where: { id: questionId, eventId },
      select: { id: true, archivedAt: true },
    });
    if (!question) throw new NotFoundException('RSVP question not found for this event');
    if (question.archivedAt) throw new BadRequestException('Archived questions cannot receive reminders');
    return question;
  }

  private eligibleGuests(kind: RsvpReminderKind, questionId: string | null): Prisma.GuestWhereInput {
    if (kind === 'QUESTION') {
      return {
        status: { in: [GuestStatus.PENDING, GuestStatus.ACCEPTED] },
        rsvpAnswers: { none: { questionId: questionId! } },
      };
    }
    return { status: kind === 'PRE_EVENT' ? GuestStatus.ACCEPTED : GuestStatus.PENDING };
  }

  async previewQuestion(eventId: string, questionId: string, userId: string, role: UserRole) {
    const event = await this.guests.verifyEventOwnership(eventId, userId, role);
    await this.requireActiveQuestion(eventId, questionId);
    const now = new Date();
    if (event.status !== EventStatus.PUBLISHED || event.event_date <= now ||
        (event.expires_at && event.expires_at <= now) ||
        (event.rsvp_reply_deadline && event.rsvp_reply_deadline <= now)) {
      throw new BadRequestException('Event is not open for RSVP reminders');
    }
    await requirePlanCapability(this.prisma, event, 'MESSAGING');
    const reminder = await this.prisma.rsvpReminder.findFirst({
      where: { eventId, kind: 'QUESTION', questionId },
      select: { id: true, status: true },
    });
    if (reminder && (reminder.status === 'FINISHED' || reminder.status === 'SKIPPED' || reminder.status === 'CANCELLED')) return [];
    const candidates = await this.prisma.guest.findMany({
      where: {
        event_id: eventId,
        ...this.eligibleGuests('QUESTION', questionId),
        phone_number: { not: null },
        ...(reminder ? { reminderAttempts: { none: { reminderId: reminder.id } } } : {}),
      },
      orderBy: [{ guest_name: 'asc' }, { id: 'asc' }],
      select: { id: true, guest_name: true, phone_number: true, status: true },
    });
    return candidates.filter((guest) => guest.phone_number && /^\+[1-9]\d{7,14}$/.test(normalizePhoneNumber(guest.phone_number)));
  }

  private async withCounts(reminder: RsvpReminder) {
    const counts = await this.prisma.rsvpReminderAttempt.groupBy({
      by: ['status'], where: { reminderId: reminder.id }, _count: { _all: true },
    });
    const attempts = { SENDING: 0, SENT: 0, FAILED: 0, UNKNOWN: 0, SKIPPED: 0 };
    for (const count of counts) attempts[count.status] = count._count._all;
    return { ...reminder, attempts };
  }

  async processDue() {
    const now = new Date();
    // A crash or timeout after submitting to a gateway may still have sent the message.
    await this.prisma.rsvpReminderAttempt.updateMany({
      where: { status: 'SENDING', claimedAt: { lt: new Date(now.getTime() - 120_000) } },
      data: { status: 'UNKNOWN' },
    });
    const due = await this.prisma.rsvpReminder.findMany({
      where: { status: { in: ['SCHEDULED', 'RUNNING'] }, sendAt: { lte: now } },
      orderBy: [{ sendAt: 'asc' }, { id: 'asc' }],
      take: 20,
    });
    for (const reminder of due) {
      if (this.stopping) break;
      try {
        await this.processReminder(reminder);
      } catch {
        this.logger.error(`Unable to process RSVP reminder ${reminder.id}`);
      }
    }
  }

  private async processReminder(reminder: RsvpReminder) {
    const event = await this.prisma.event.findUnique({ where: { id: reminder.eventId } });
    const question = reminder.kind === 'QUESTION'
      ? await this.prisma.rsvpQuestion.findFirst({
          where: { id: reminder.questionId!, eventId: reminder.eventId, archivedAt: null },
          select: { label: true },
        })
      : null;
    const now = new Date();
    if (!event || event.status !== 'PUBLISHED' || event.event_date <= now ||
        (event.expires_at && event.expires_at <= now) ||
        (reminder.kind !== 'PRE_EVENT' && event.rsvp_reply_deadline && event.rsvp_reply_deadline <= now) ||
        (reminder.kind === 'QUESTION' && !question)) {
      await this.prisma.rsvpReminder.updateMany({
        where: { id: reminder.id, status: { in: ['SCHEDULED', 'RUNNING'] } },
        data: { status: 'SKIPPED' },
      });
      return;
    }

    const inviteBase = process.env.RSVP_INVITATION_BASE_URL;
    const template = {
      RSVP: process.env.RSVP_WHATSAPP_TEMPLATE,
      PRE_EVENT: process.env.RSVP_PRE_EVENT_WHATSAPP_TEMPLATE,
      QUESTION: process.env.RSVP_QUESTION_WHATSAPP_TEMPLATE,
    }[reminder.kind];
    const deliveryUrl = process.env.NOTIFICATION_DELIVERY_URL;
    if (!inviteBase || !deliveryUrl ||
        (process.env.NODE_ENV === 'production' && !deliveryUrl.startsWith('https://')) ||
        (reminder.channel === 'WHATSAPP' && !template)) return;
    const base = new URL(inviteBase);
    if (base.protocol !== 'https:' && !(base.protocol === 'http:' && process.env.NODE_ENV !== 'production')) return;

    if (reminder.status === 'SCHEDULED') {
      const started = await this.prisma.rsvpReminder.updateMany({
        where: { id: reminder.id, status: 'SCHEDULED' },
        data: { status: 'RUNNING' },
      });
      if (!started.count) return;
    }

    const candidates = await this.prisma.guest.findMany({
      where: {
        event_id: event.id,
        ...this.eligibleGuests(reminder.kind, reminder.questionId),
        phone_number: { not: null },
        reminderAttempts: { none: { reminderId: reminder.id } },
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 25,
    });
    if (!candidates.length) {
      await this.prisma.rsvpReminder.updateMany({
        where: { id: reminder.id, status: 'RUNNING', attempts: { none: { status: 'SENDING' } } },
        data: { status: 'FINISHED' },
      });
      return;
    }
    for (const candidate of candidates) {
      if (this.stopping) break;
      await this.sendOnce(reminder, candidate.id, base, template, question?.label);
    }
  }

  private async sendOnce(reminder: RsvpReminder, guestId: string, base: URL, template?: string, questionLabel?: string) {
    const key = { reminderId: reminder.id, guestId };
    const claimed = await this.prisma.rsvpReminderAttempt.createMany({
      data: [key],
      skipDuplicates: true,
    });
    if (!claimed.count) return;

    const now = new Date();
    const guest = await this.prisma.guest.findFirst({
      where: {
        id: guestId, event_id: reminder.eventId,
        ...this.eligibleGuests(reminder.kind, reminder.questionId),
        event: {
          status: 'PUBLISHED', event_date: { gt: now },
          OR: [{ expires_at: null }, { expires_at: { gt: now } }],
          ...(reminder.kind !== 'PRE_EVENT' ? {
            AND: [{ OR: [{ rsvp_reply_deadline: null }, { rsvp_reply_deadline: { gt: now } }] }],
          } : {}),
          rsvpReminders: { some: {
            id: reminder.id, status: 'RUNNING',
            ...(reminder.kind === 'QUESTION' ? { question: { archivedAt: null } } : {}),
          } },
        },
      },
      select: { phone_number: true, invitation_token: true },
    });
    const phone = guest?.phone_number ? normalizePhoneNumber(guest.phone_number) : '';
    let status: RsvpReminderAttemptStatus = 'SKIPPED';
    let messageId: string | undefined;
    if (guest && /^\+[1-9]\d{7,14}$/.test(phone)) {
      const invitationUrl = new URL(`/invite/${encodeURIComponent(guest.invitation_token)}`, base).href;
      const sms = {
        RSVP: `تذكير بتأكيد حضورك. يرجى الرد عبر رابط دعوتك: ${invitationUrl}`,
        PRE_EVENT: `تذكير بقرب موعد المناسبة. تفاصيل الموعد والمكان في دعوتك: ${invitationUrl}`,
        QUESTION: `تذكير بالإجابة عن سؤال الدعوة: ${questionLabel ?? ''}. يرجى الرد عبر رابط دعوتك: ${invitationUrl}`,
      }[reminder.kind];
      try {
        const result = reminder.channel === 'SMS'
          ? await this.provider.sendSms(phone, sms)
          : await this.provider.sendWhatsApp(phone, template!, {
              invitationUrl,
              ...(reminder.kind === 'QUESTION' && questionLabel ? { questionLabel } : {}),
            });
        status = result.success ? 'SENT' : 'FAILED';
        messageId = result.messageId;
      } catch {
        status = 'UNKNOWN';
      }
    }
    await this.prisma.rsvpReminderAttempt.updateMany({
      where: { ...key, status: 'SENDING' },
      data: { status, messageId },
    });
  }
}
