import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { EventStatus, type Event } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockPlanEvent, readEventPlan, requirePlanCapability } from '../../billing/plan-policy';
import { GuestsService } from './guests.service';
import { eventUpdateDeliveryConfig, selectEventUpdateRecipients } from './whatsapp-dispatch';

const PREVIEW_TTL = 30 * 60_000;
const AUDIENCE = 'NON_DECLINED' as const;

@Injectable()
export class EventCancellationService {
  constructor(private readonly prisma: PrismaService, private readonly guests: GuestsService) {}

  private assertCancellable(event: Event) {
    if (event.status === EventStatus.CANCELLED) throw new ConflictException('Event is already cancelled');
    if (event.status !== EventStatus.PUBLISHED || (event.expires_at && event.expires_at <= new Date())) {
      throw new BadRequestException('Only a published, unexpired event can be cancelled');
    }
  }

  async preview(eventId: string, hostId: string, notifyGuests: boolean, note?: string) {
    await this.guests.verifyEventOwnership(eventId, hostId);
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      this.assertCancellable(event);
      const plan = await readEventPlan(tx, event);
      const canNotify = plan.capabilities.includes('MESSAGING');
      const sendingConfigured = !!eventUpdateDeliveryConfig('CANCELLATION');
      const selection = notifyGuests
        ? await selectEventUpdateRecipients(tx, eventId, AUDIENCE)
        : { recipients: [], duplicatePhones: 0, invalidPhones: 0 };
      const previewId = randomUUID();
      const expiresAt = new Date(Date.now() + PREVIEW_TTL);
      const message = ['تم إلغاء المناسبة.', note?.trim()].filter(Boolean).join(' ');
      const data = { previewId, expiresAt, message, notifyGuests, scheduleRevision: event.schedule_revision, previewRecipients: selection.recipients };
      await tx.eventCancellation.upsert({ where: { eventId }, create: { eventId, ...data }, update: data });
      return {
        eventId, previewId, expiresAt, message, notifyGuests, canNotify, sendingConfigured, ...selection,
        canConfirm: !selection.recipients.length || (canNotify && sendingConfigured),
      };
    });
  }

  async confirm(eventId: string, hostId: string, requestedPreviewId: string) {
    await this.guests.verifyEventOwnership(eventId, hostId);
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      const cancellation = await tx.eventCancellation.findUnique({ where: { eventId } });
      if (!cancellation) throw new NotFoundException('Cancellation preview not found');
      if (cancellation.previewId !== requestedPreviewId.toLowerCase()) throw new ConflictException('Preview is stale. Preview the cancellation again');
      const changeId = cancellation.previewId;
      if (cancellation.confirmedAt) {
        const change = await tx.eventScheduleChange.findUniqueOrThrow({ where: { id: changeId }, select: { queuedCount: true } });
        return { eventId, changeId, cancelledAt: cancellation.confirmedAt, stoppedReminders: cancellation.stoppedReminders, queued: change.queuedCount };
      }
      this.assertCancellable(event);
      if (cancellation.expiresAt <= new Date() || cancellation.scheduleRevision !== event.schedule_revision) {
        throw new ConflictException('Preview expired or the schedule changed. Preview the cancellation again');
      }
      const { recipients } = cancellation.notifyGuests
        ? await selectEventUpdateRecipients(tx, eventId, AUDIENCE)
        : { recipients: [] };
      if (!isDeepStrictEqual(recipients, cancellation.previewRecipients)) {
        throw new ConflictException({ message: 'Recipients changed. Preview the cancellation again.', error: 'EVENT_CANCELLATION_PREVIEW_STALE' });
      }
      if (recipients.length) {
        await requirePlanCapability(tx, event, 'MESSAGING');
        if (!eventUpdateDeliveryConfig('CANCELLATION')) {
          throw new ServiceUnavailableException('WhatsApp delivery for cancellations is not configured');
        }
      }

      const cancelledAt = new Date();
      const updated = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.CANCELLED, schedule_revision: { increment: 1 } },
        select: { schedule_revision: true },
      });
      const stopped = await tx.rsvpReminder.updateMany({
        where: { eventId, status: { in: ['SCHEDULED', 'RUNNING'] } },
        data: { status: 'CANCELLED' },
      });
      await tx.invitationDispatch.updateMany({
        where: { status: 'QUEUED', guest: { event_id: eventId } },
        data: { status: 'SKIPPED', error: 'Event was cancelled' },
      });
      await tx.eventUpdateDelivery.updateMany({
        where: { status: 'QUEUED', change: { eventId } },
        data: { status: 'SKIPPED', error: 'Event was cancelled' },
      });
      await tx.eventScheduleChange.create({
        data: {
          id: changeId, eventId, revision: updated.schedule_revision, kind: 'CANCELLATION', notice: cancellation.message,
          eventTitle: event.event_title, eventDate: event.event_date, locationName: event.location_name, locationUrl: event.location_url,
          dateChanged: false, locationChanged: false, audience: cancellation.notifyGuests ? AUDIENCE : null,
          confirmedAt: cancelledAt, queuedCount: recipients.length,
        },
      });
      if (recipients.length) {
        await tx.eventUpdateDelivery.createMany({ data: recipients.map(recipient => ({ ...recipient, changeId })) });
      }
      await tx.eventCancellation.update({
        where: { eventId }, data: { confirmedAt: cancelledAt, stoppedReminders: stopped.count, previewRecipients: [] },
      });
      return { eventId, changeId, cancelledAt, stoppedReminders: stopped.count, queued: recipients.length };
    });
  }
}
