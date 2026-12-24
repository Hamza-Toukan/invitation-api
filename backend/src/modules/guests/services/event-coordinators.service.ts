import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CoordinatorPermission, type Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { normalizePhoneNumber } from '../../auth/utils/phone.util';
import { lockPlanEvent } from '../../billing/plan-policy';
import { GuestsService } from './guests.service';

const memberFields = {
  userId: true, permissions: true, addedAt: true, updatedAt: true,
  user: { select: { name: true, phone_number: true } },
} satisfies Prisma.EventCoordinatorSelect;

@Injectable()
export class EventCoordinatorsService {
  constructor(private readonly prisma: PrismaService, private readonly guests: GuestsService) {}

  async list(eventId: string, ownerId: string) {
    await this.guests.verifyEventOwnership(eventId, ownerId);
    const members = await this.prisma.eventCoordinator.findMany({
      where: { eventId }, orderBy: [{ addedAt: 'asc' }, { userId: 'asc' }], select: memberFields,
    });
    return members.map(({ user, ...member }) => ({ ...member, name: user.name, phoneNumber: user.phone_number }));
  }

  async myEvents(userId: string) {
    const memberships = await this.prisma.eventCoordinator.findMany({
      where: { userId },
      select: { permissions: true, event: { select: { id: true, event_title: true, event_date: true, status: true } } },
      orderBy: [{ event: { event_date: 'desc' } }, { eventId: 'asc' }],
    });
    return memberships.map(({ permissions, event }) => ({ eventId: event.id, title: event.event_title, date: event.event_date, status: event.status, permissions }));
  }

  async grant(eventId: string, ownerId: string, phoneNumber: string, permissions: CoordinatorPermission[]) {
    await this.guests.verifyEventOwnership(eventId, ownerId);
    const phone = normalizePhoneNumber(phoneNumber);
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new BadRequestException('Invalid phone number');
    return this.prisma.$transaction(async tx => {
      await this.lockOwnedEvent(tx, eventId, ownerId);
      const user = await tx.user.findUnique({ where: { phone_number: phone }, select: { id: true } });
      if (!user) throw new NotFoundException('The coordinator must sign in before being assigned');
      if (user.id === ownerId) throw new BadRequestException('The event owner already has access');
      const key = { eventId, userId: user.id };
      const previous = await tx.eventCoordinator.findUnique({ where: { eventId_userId: key }, select: { permissions: true } });
      const { user: profile, ...member } = await tx.eventCoordinator.upsert({
        where: { eventId_userId: key }, create: { ...key, permissions }, update: { permissions }, select: memberFields,
      });
      if (!previous || previous.permissions.length !== permissions.length || permissions.some(permission => !previous.permissions.includes(permission))) {
        await tx.event.update({ where: { id: eventId }, data: { updatedAt: new Date() } });
        await tx.auditLog.create({
          data: {
            actor_id: ownerId, action: 'EVENT_COORDINATOR_PERMISSIONS_SET', entity_type: 'EVENT', entity_id: eventId,
            old_values: previous ? { userId: user.id, permissions: previous.permissions } : undefined,
            new_values: { userId: user.id, permissions },
          },
        });
      }
      return { ...member, name: profile.name, phoneNumber: profile.phone_number };
    });
  }

  async revoke(eventId: string, ownerId: string, userId: string) {
    await this.guests.verifyEventOwnership(eventId, ownerId);
    await this.prisma.$transaction(async tx => {
      await this.lockOwnedEvent(tx, eventId, ownerId);
      const removed = await tx.eventCoordinator.deleteMany({ where: { eventId, userId } });
      if (removed.count) {
        await tx.event.update({ where: { id: eventId }, data: { updatedAt: new Date() } });
        await tx.auditLog.create({
          data: { actor_id: ownerId, action: 'EVENT_COORDINATOR_REVOKED', entity_type: 'EVENT', entity_id: eventId, old_values: { userId } },
        });
      }
    });
  }

  private async lockOwnedEvent(tx: Prisma.TransactionClient, eventId: string, ownerId: string) {
    await lockPlanEvent(tx, eventId);
    const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { host_id: true } });
    if (event.host_id !== ownerId) throw new ForbiddenException('Only the event owner can manage coordinators');
  }
}
