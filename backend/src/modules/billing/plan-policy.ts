import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EventStatus, OrderStatus, PlanCapability, type Event, type Prisma } from '@prisma/client';
import { storedInvitationDesign } from '../events/invitation-design.config';

export const GALLERY_IMAGE_LIMIT = 15;
export const BASIC_PLAN_SLUG = 'basic-tier';
export const VIP_PLAN_SLUG = 'premium-vip';
type PlanEvent = Pick<Event, 'id' | 'status' | 'legacy_plan_access'>;

export async function lockPlanEvent(db: Prisma.TransactionClient, eventId: string) {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM events WHERE id = ${eventId}::uuid FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Event not found');
}

export async function readEventPlan(db: Prisma.TransactionClient, event: PlanEvent) {
  const order = await db.order.findFirst({
    ...activeOrderQuery(event.id),
    select: { pricing_plan_id: true, plan_max_guests: true, plan_capabilities: true },
  });
  if (order && order.plan_max_guests !== null) {
    return {
      state: 'PAID' as const, planId: order.pricing_plan_id,
      maxGuests: order.plan_max_guests, capabilities: order.plan_capabilities,
    };
  }
  if (order || event.legacy_plan_access) {
    return { state: 'LEGACY' as const, planId: null, maxGuests: null, capabilities: Object.values(PlanCapability) };
  }
  return { state: 'UNPAID' as const, planId: null, maxGuests: null, capabilities: [] as PlanCapability[] };
}

export function activeOrderQuery(eventId: string) {
  return {
    where: { event_id: eventId, status: OrderStatus.COMPLETED },
    orderBy: [{ upgrade_from_order_id: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
  } satisfies Prisma.OrderFindFirstArgs;
}

export async function requirePlanCapability(db: Prisma.TransactionClient, event: PlanEvent, capability: PlanCapability, allowDraft = false) {
  const plan = await readEventPlan(db, event);
  if (plan.capabilities.includes(capability) ||
      (allowDraft && plan.state === 'UNPAID' && event.status === EventStatus.DRAFT)) return plan.state;
  throw new ForbiddenException({
    message: `An eligible paid plan is required for ${capability}`,
    error: 'PLAN_FEATURE_REQUIRED',
  });
}

export async function eventGalleryLimit(db: Prisma.TransactionClient, event: PlanEvent) {
  const plan = await readEventPlan(db, event);
  if (plan.state === 'LEGACY') return null;
  const preparingDraft = plan.state === 'UNPAID' && event.status === EventStatus.DRAFT;
  return preparingDraft || plan.capabilities.includes('PHOTO_GALLERY') ? GALLERY_IMAGE_LIMIT : 0;
}

export function assertGalleryFits(count: number, limit: number | null) {
  if (limit === 0 && count > 0) {
    throw new ForbiddenException({ message: 'The plan does not include the photo gallery', error: 'PLAN_FEATURE_REQUIRED' });
  }
  if (limit !== null && count > limit) {
    throw new BadRequestException({ message: `This event allows at most ${limit} gallery images.`, error: 'PLAN_GALLERY_LIMIT_EXCEEDED' });
  }
}

export async function assertGuestCapacity(db: Prisma.TransactionClient, eventId: string, maxGuests: number, additional = 0) {
  const current = await db.guest.count({ where: { event_id: eventId } });
  if (current + additional > maxGuests) {
    throw new BadRequestException({
      message: `This plan allows ${maxGuests} guest invitations. This operation would use ${current + additional}.`,
      error: 'PLAN_GUEST_LIMIT_EXCEEDED',
    });
  }
}

export async function assertEventFitsPlan(db: Prisma.TransactionClient, eventId: string, maxGuests: number, capabilities: PlanCapability[]) {
  await assertGuestCapacity(db, eventId, maxGuests);
  const images = await db.eventGallery.count({ where: { event_id: eventId } });
  const galleryLimit = capabilities.includes(PlanCapability.PHOTO_GALLERY) ? GALLERY_IMAGE_LIMIT : 0;
  if (images > galleryLimit) {
    throw new BadRequestException({
      message: `This plan allows ${galleryLimit} gallery images. Remove images or select a plan that includes them.`,
      error: 'PLAN_CONTENT_NOT_INCLUDED',
    });
  }
  if (!galleryLimit) {
    const design = await db.invitationDesign.findUnique({ where: { eventId }, select: { draftConfig: true } });
    if (storedInvitationDesign(design?.draftConfig)?.sections.includes('GALLERY')) {
      throw new BadRequestException({
        message: 'This plan does not include the gallery section selected in the invitation design.',
        error: 'PLAN_CONTENT_NOT_INCLUDED',
      });
    }
  }
  if (!capabilities.includes(PlanCapability.TABLE_SEATING) &&
      await db.eventTable.count({ where: { event_id: eventId } }) > 0) {
    throw new BadRequestException({
      message: 'This plan does not include the tables set up for this event.',
      error: 'PLAN_CONTENT_NOT_INCLUDED',
    });
  }
}
