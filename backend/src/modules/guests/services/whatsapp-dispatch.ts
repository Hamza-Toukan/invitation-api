import { EventStatus, EventUpdateAudience, EventUpdateKind, GuestStatus, InvitationDispatchStatus, type Event, type Prisma } from '@prisma/client';
import { normalizePhoneNumber } from '../../auth/utils/phone.util';

export const GATEWAY_REJECTED = 'Gateway explicitly rejected the invitation';
export const DELIVERY_FAILED = 'Provider reported delivery failure';
export const UNKNOWN_OUTCOME = 'Sending outcome could not be confirmed';
export const confirmedInvitationFailures = [GATEWAY_REJECTED, DELIVERY_FAILED];

export function isRetryableInvitationFailure(dispatch: { status: InvitationDispatchStatus; error: string | null }) {
  return dispatch.status === InvitationDispatchStatus.FAILED && confirmedInvitationFailures.includes(dispatch.error ?? '');
}

export function isInvitationDispatchOpen(event: Pick<Event, 'status' | 'event_date' | 'expires_at'>, now = new Date()) {
  return event.status === EventStatus.PUBLISHED && event.event_date > now &&
    (!event.expires_at || event.expires_at > now);
}

export const DELIVERY_TRANSITIONS = {
  SENT: ['SENDING', 'UNKNOWN'],
  FAILED: ['SENDING', 'SENT', 'UNKNOWN', 'FAILED'],
  DELIVERED: ['SENDING', 'SENT', 'UNKNOWN', 'FAILED'],
  READ: ['SENDING', 'SENT', 'UNKNOWN', 'FAILED', 'DELIVERED'],
} satisfies Record<string, InvitationDispatchStatus[]>;

export type CallbackStatus = keyof typeof DELIVERY_TRANSITIONS;

export function normalizedWhatsAppPhone(phone: string | null) {
  if (!phone) return null;
  const normalized = normalizePhoneNumber(phone);
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

export function whatsAppDeliveryConfig(template: string | undefined) {
  const deliveryUrl = process.env.NOTIFICATION_DELIVERY_URL;
  const invitationBase = process.env.RSVP_INVITATION_BASE_URL;
  if (process.env.INVITATION_WHATSAPP_ENABLED !== 'true' || !template || !deliveryUrl || !invitationBase) return null;
  try {
    const base = new URL(invitationBase);
    const gateway = new URL(deliveryUrl);
    const validProtocol = (url: URL) => url.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && url.protocol === 'http:');
    return validProtocol(base) && validProtocol(gateway) ? { template, base } : null;
  } catch {
    return null;
  }
}

export function eventUpdateDeliveryConfig(kind: EventUpdateKind) {
  return whatsAppDeliveryConfig(kind === 'CANCELLATION'
    ? process.env.EVENT_CANCELLATION_WHATSAPP_TEMPLATE
    : process.env.EVENT_UPDATE_WHATSAPP_TEMPLATE);
}

export async function selectEventUpdateRecipients(tx: Prisma.TransactionClient, eventId: string, audience: EventUpdateAudience) {
  const guests = await tx.guest.findMany({
    where: { event_id: eventId, status: audience === 'ACCEPTED' ? GuestStatus.ACCEPTED : { not: GuestStatus.DECLINED } },
    select: { id: true, guest_name: true, phone_number: true, status: true },
    orderBy: { id: 'asc' },
  });
  guests.sort((a, b) => Number(b.status === GuestStatus.ACCEPTED) - Number(a.status === GuestStatus.ACCEPTED));
  const recipients: { guestId: string; guestName: string; phoneNumber: string }[] = [];
  const phones = new Set<string>();
  let invalidPhones = 0;
  let duplicatePhones = 0;
  for (const guest of guests) {
    const phone = normalizedWhatsAppPhone(guest.phone_number);
    if (!phone) { invalidPhones++; continue; }
    if (phones.has(phone)) { duplicatePhones++; continue; }
    phones.add(phone);
    recipients.push({ guestId: guest.id, guestName: guest.guest_name, phoneNumber: phone });
  }
  return { recipients, invalidPhones, duplicatePhones };
}
