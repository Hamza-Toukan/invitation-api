import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CoordinatorPermission, UserRole, type Event, type Guest, type Prisma } from '@prisma/client';

type Permissions = CoordinatorPermission[] | null;

export function hasCoordinatorPermission(permissions: Permissions, permission: CoordinatorPermission) {
  if (permissions === null || permissions.includes(permission)) return true;
  if (permission === 'GUESTS_READ') return permissions.includes('GUESTS_WRITE') || permissions.includes('GUESTS_DELETE');
  if (permission === 'RSVP_READ') return permissions.includes('RSVP_WRITE');
  return false;
}

export async function requireCoordinatorAccess(
  db: Prisma.TransactionClient, event: Pick<Event, 'id' | 'host_id'>, userId: string, role: UserRole | undefined,
  ...anyOf: CoordinatorPermission[]
): Promise<Permissions> {
  if (event.host_id === userId || role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN) return null;
  const member = await db.eventCoordinator.findUnique({
    where: { eventId_userId: { eventId: event.id, userId } }, select: { permissions: true },
  });
  if (!member || !anyOf.some(permission => hasCoordinatorPermission(member.permissions, permission))) {
    throw new ForbiddenException({ message: 'The required event coordinator permission is missing', error: 'COORDINATOR_PERMISSION_REQUIRED' });
  }
  return member.permissions;
}

export async function getCoordinatorAccess(
  db: Prisma.TransactionClient, eventId: string, userId: string, role: UserRole | undefined,
  ...anyOf: CoordinatorPermission[]
) {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw new NotFoundException('Event not found');
  const permissions = await requireCoordinatorAccess(db, event, userId, role, ...anyOf);
  return { event, permissions };
}

export function guestForCoordinator(guest: Guest, permissions: Permissions) {
  if (permissions === null) return guest;
  const { invitation_token, qr_code_hash, phone_number, notes, ...details } = guest;
  const canReadGuests = hasCoordinatorPermission(permissions, 'GUESTS_READ');
  const canReadRsvp = hasCoordinatorPermission(permissions, 'RSVP_READ');
  return {
    ...details,
    ...(canReadGuests ? { phone_number } : {}),
    ...(canReadGuests && canReadRsvp ? { notes } : {}),
  };
}
