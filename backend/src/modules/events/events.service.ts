import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { EventStatus, GuestStatus, UserRole, OrderStatus, Prisma } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';
import { PrismaService } from '../../prisma/prisma.service';
import { assertGalleryFits, eventGalleryLimit, lockPlanEvent } from '../billing/plan-policy';
import { assertGalleryEditable } from './invitation-gallery.service';
import {
  CreateEventDto,
  UpdateEventDto,
  AddGalleryImageDto,
  RsvpSummaryDto,
} from './dto';
import { I18nService } from '../../common/i18n/i18n.service';
import { SupportedLanguage } from '../../common/i18n/i18n.types';

function isEventMusicUpload(url: string | null | undefined) {
  if (!url) return false;
  try {
    return /\/events\/[a-f\d-]{36}\/music\//i.test(decodeURIComponent(new URL(url).pathname));
  } catch {
    return false;
  }
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Creates a new event invitation in DRAFT status linked to the host.
   */
  async createEvent(
    hostId: string,
    dto: CreateEventDto,
    lang: SupportedLanguage = 'ar',
  ) {
    if (isEventMusicUpload(dto.musicUrl)) throw new BadRequestException('Upload custom music through the invitation music editor');
    // 1. Verify template exists
    const template = await this.prisma.template.findUnique({
      where: { id: dto.templateId },
    });

    if (!template?.is_active) {
      throw new NotFoundException(
        `${this.i18n.t('event.not_found', lang)} (Template not found)`,
      );
    }

    // 2. Insert event
    const event = await this.prisma.event.create({
      data: {
        host_id: hostId,
        template_id: dto.templateId,
        event_title: dto.eventTitle,
        event_date: new Date(dto.eventDate),
        time_zone: dto.timeZone ?? undefined,
        location_name: dto.locationName ?? null,
        location_url: dto.locationUrl ?? null,
        location_coordinates: (dto.locationCoordinates as any) ?? null,
        music_url: dto.musicUrl ?? null,
        custom_config: (dto.customConfig as any) ?? template.default_config,
        status: EventStatus.DRAFT,
      },
      include: {
        template: {
          select: {
            id: true,
            name: true,
            slug: true,
            category: true,
            preview_image_url: true,
          },
        },
        gallery: {
          orderBy: { display_order: 'asc' },
        },
      },
    });

    return {
      ...event,
      rsvpSummary: this.computeRsvpSummary([]),
    };
  }

  /**
   * Retrieves all events belonging to the host, with gallery and RSVP summaries.
   */
  async getMyEvents(hostId: string) {
    const events = await this.prisma.event.findMany({
      where: { host_id: hostId },
      include: {
        template: {
          select: {
            id: true,
            name: true,
            slug: true,
            category: true,
            preview_image_url: true,
          },
        },
        gallery: {
          orderBy: { display_order: 'asc' },
        },
        guests: {
          select: {
            status: true,
            checked_in: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return events.map((event) => {
      const { guests, ...rest } = event;
      return {
        ...rest,
        rsvpSummary: this.computeRsvpSummary(guests),
      };
    });
  }

  /**
   * Retrieves an event by ID with permission check (owner or admin).
   */
  async getEventById(
    eventId: string,
    userId: string,
    userRole: UserRole,
    lang: SupportedLanguage = 'ar',
  ) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        template: {
          select: {
            id: true,
            name: true,
            slug: true,
            category: true,
            preview_image_url: true,
          },
        },
        gallery: {
          orderBy: { display_order: 'asc' },
        },
        guests: {
          select: {
            status: true,
            checked_in: true,
          },
        },
      },
    });

    if (!event) {
      throw new NotFoundException(this.i18n.t('event.not_found', lang));
    }

    this.checkOwnership(event.host_id, userId, userRole, lang);

    const { guests, ...rest } = event;
    return {
      ...rest,
      rsvpSummary: this.computeRsvpSummary(guests),
    };
  }

  /**
   * Updates event configuration, schedule, title, or music.
   */
  async updateEvent(
    eventId: string,
    userId: string,
    userRole: UserRole,
    dto: UpdateEventDto,
    lang: SupportedLanguage = 'ar',
  ) {
    const existing = await this.prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!existing) {
      throw new NotFoundException(this.i18n.t('event.not_found', lang));
    }

    this.checkOwnership(existing.host_id, userId, userRole, lang);

    if (dto.templateId && dto.templateId !== existing.template_id) {
      const templateExists = await this.prisma.template.findUnique({
        where: { id: dto.templateId },
      });
      if (!templateExists?.is_active) {
        throw new NotFoundException('Template not found');
      }
    }

    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const current = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      if (current.status === EventStatus.CANCELLED) throw new ConflictException('A cancelled event cannot be edited');
      if (dto.musicUrl !== undefined && dto.musicUrl !== current.music_url &&
          (current.music_revision > 0 || isEventMusicUpload(dto.musicUrl))) {
        throw new ConflictException('Use the invitation music editor for this event');
      }
      if ((dto.customConfig != null || (dto.templateId && dto.templateId !== current.template_id)) &&
          await tx.invitationDesign.findUnique({ where: { eventId }, select: { eventId: true } })) {
        throw new ConflictException('Use the design editor for this invitation. Its template is fixed.');
      }
      const eventDate = dto.eventDate ? new Date(dto.eventDate) : undefined;
      const dateChanged = eventDate !== undefined && eventDate.getTime() !== current.event_date.getTime();
      const locationChanged =
        (dto.locationName !== undefined && dto.locationName !== current.location_name) ||
        (dto.locationUrl !== undefined && dto.locationUrl !== current.location_url) ||
        (dto.locationCoordinates != null && !isDeepStrictEqual(dto.locationCoordinates, current.location_coordinates));
      const updated = await tx.event.update({
        where: { id: eventId },
        data: {
          template_id: dto.templateId,
          event_title: dto.eventTitle,
          event_date: eventDate,
          time_zone: dto.timeZone ?? undefined,
          location_name: dto.locationName,
          location_url: dto.locationUrl,
          location_coordinates: dto.locationCoordinates ?? undefined,
          music_url: dto.musicUrl,
          custom_config: dto.customConfig ?? undefined,
          schedule_revision: dateChanged || locationChanged ? { increment: 1 } : undefined,
          expires_at: dateChanged && current.status === EventStatus.PUBLISHED && current.expires_at
            ? new Date(current.expires_at.getTime() + eventDate.getTime() - current.event_date.getTime())
            : undefined,
        },
        include: {
          template: {
            select: { id: true, name: true, slug: true, category: true, preview_image_url: true },
          },
          gallery: { orderBy: { display_order: 'asc' } },
        },
      });

      const change = current.status === EventStatus.PUBLISHED && (dateChanged || locationChanged)
        ? await tx.eventScheduleChange.create({
            data: {
              eventId, revision: updated.schedule_revision, eventTitle: updated.event_title, eventDate: updated.event_date,
              locationName: updated.location_name,
              locationUrl: updated.location_url ?? this.mapsUrl(updated.location_coordinates),
              dateChanged, locationChanged,
            },
            select: { id: true },
          })
        : null;
      return { ...updated, scheduleChangeId: change?.id ?? null };
    });
  }

  private mapsUrl(coordinates: Prisma.JsonValue) {
    if (!coordinates || Array.isArray(coordinates) || typeof coordinates !== 'object') return null;
    const { lat, lng } = coordinates;
    return typeof lat === 'number' && typeof lng === 'number' ? `https://maps.google.com/?q=${lat},${lng}` : null;
  }

  /**
   * Adds an image to an event's gallery showcase.
   */
  async addGalleryImage(
    eventId: string,
    userId: string,
    userRole: UserRole,
    dto: AddGalleryImageDto,
    lang: SupportedLanguage = 'ar',
  ) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event) {
      throw new NotFoundException(this.i18n.t('event.not_found', lang));
    }

    this.checkOwnership(event.host_id, userId, userRole, lang);

    return this.prisma.$transaction(async (tx) => {
      await lockPlanEvent(tx, eventId);
      const current = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      assertGalleryEditable(current);
      let imagePath: string;
      try {
        imagePath = decodeURIComponent(new URL(dto.imageUrl.includes('://') ? dto.imageUrl : `https://${dto.imageUrl}`).pathname);
      } catch {
        throw new BadRequestException('Invalid image URL');
      }
      if (/\/events\/[a-f\d-]{36}\/gallery\//i.test(imagePath)) {
        throw new BadRequestException('Use the gallery upload endpoint for event-scoped images');
      }
      const limit = await eventGalleryLimit(tx, current);
      const count = await tx.eventGallery.count({ where: { event_id: eventId } });
      assertGalleryFits(count + 1, limit);
      const image = await tx.eventGallery.create({
        data: { event_id: eventId, image_url: dto.imageUrl, display_order: dto.displayOrder ?? 0 },
      });
      await tx.event.update({ where: { id: eventId }, data: { gallery_revision: { increment: 1 } } });
      return image;
    });
  }

  /**
   * Deletes an image from the event's gallery.
   */
  async deleteGalleryImage(
    eventId: string,
    imageId: string,
    userId: string,
    userRole: UserRole,
    lang: SupportedLanguage = 'ar',
  ) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event) {
      throw new NotFoundException(this.i18n.t('event.not_found', lang));
    }

    this.checkOwnership(event.host_id, userId, userRole, lang);

    await this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const current = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      assertGalleryEditable(current);
      const deleted = await tx.eventGallery.deleteMany({ where: { id: imageId, event_id: eventId } });
      if (!deleted.count) throw new NotFoundException('Gallery image not found on this event');
      await tx.event.update({ where: { id: eventId }, data: { gallery_revision: { increment: 1 } } });
    });

    return {
      success: true,
      message: this.i18n.t('gallery.deleted', lang),
    };
  }

  /**
   * Deletes an event draft or uncompleted event.
   */
  async deleteEvent(
    eventId: string,
    userId: string,
    userRole: UserRole,
    lang: SupportedLanguage = 'ar',
  ) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        orders: true,
      },
    });

    if (!event) {
      throw new NotFoundException(this.i18n.t('event.not_found', lang));
    }

    this.checkOwnership(event.host_id, userId, userRole, lang);

    const hasCompletedOrder = event.orders.some(
      (o) => o.status === OrderStatus.COMPLETED,
    );
    if (hasCompletedOrder && userRole !== UserRole.SUPER_ADMIN && userRole !== UserRole.ADMIN) {
      throw new BadRequestException(
        'Cannot delete an event with a completed paid order. Please contact support.',
      );
    }

    // Delete any pending orders first due to Restrict relation, then delete event
    await this.prisma.$transaction(async (tx) => {
      await tx.order.deleteMany({
        where: { event_id: eventId },
      });
      await tx.event.delete({
        where: { id: eventId },
      });
    });

    return {
      success: true,
      message: 'Event deleted successfully',
    };
  }

  /**
   * Validates that the requesting user is the host owner or has administrative privileges.
   */
  private checkOwnership(
    hostId: string,
    userId: string,
    userRole: UserRole,
    lang: SupportedLanguage,
  ): void {
    if (
      userRole !== UserRole.ADMIN &&
      userRole !== UserRole.SUPER_ADMIN &&
      hostId !== userId
    ) {
      throw new ForbiddenException(this.i18n.t('event.forbidden', lang));
    }
  }

  /**
   * Aggregates RSVP statistics from the guest list.
   */
  private computeRsvpSummary(
    guests: Array<{ status: GuestStatus; checked_in: boolean }>,
  ): RsvpSummaryDto {
    let acceptedCount = 0;
    let declinedCount = 0;
    let pendingCount = 0;
    let checkedInCount = 0;

    for (const g of guests) {
      if (g.status === GuestStatus.ACCEPTED) acceptedCount++;
      else if (g.status === GuestStatus.DECLINED) declinedCount++;
      else pendingCount++;

      if (g.checked_in) checkedInCount++;
    }

    return {
      totalGuests: guests.length,
      acceptedCount,
      declinedCount,
      pendingCount,
      checkedInCount,
    };
  }
}
