import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventStatus, OrderStatus, Prisma, UserRole } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { editableDraftDesign, type InvitationDesignSnapshot } from './invitation-design.config';
import { draftMusicUrl } from './invitation-music.service';
import { galleryImages, galleryRows } from './invitation-gallery.snapshot';
import { templateMediaFields } from './template-catalog';

const PREVIEW_LIFETIME_MS = 48 * 60 * 60 * 1000;

export const previewInvitationFields = {
  event_title: true, event_date: true, time_zone: true, location_name: true, location_coordinates: true, location_url: true,
  music_url: true, music_draft_url: true, music_revision: true, custom_config: true, invitationDesign: true,
  cover_draft_url: true,
  template: { select: { slug: true, category: true, default_config: true, preview_image_url: true, ...templateMediaFields } },
  gallery: galleryRows,
} satisfies Prisma.EventSelect;

export function previewInvitationEvent(
  event: Prisma.EventGetPayload<{ select: typeof previewInvitationFields }>,
  design: InvitationDesignSnapshot | null,
) {
  return {
    title: event.event_title,
    date: event.event_date,
    timeZone: event.time_zone,
    locationName: event.location_name,
    locationCoordinates: event.location_coordinates,
    locationUrl: event.location_url,
    musicUrl: draftMusicUrl(event) ?? (event.music_revision ? null : design?.templateMusicUrl ?? null),
    customConfig: event.custom_config,
    coverImageUrl: event.cover_draft_url ?? design?.templateCoverImageUrl ?? null,
    design,
    template: {
      slug: design?.templateSlug ?? event.template.slug,
      category: design?.templateCategory ?? event.template.category,
      previewImageUrl: design?.templatePreviewImageUrl === undefined
        ? event.template.preview_image_url ?? null : design.templatePreviewImageUrl,
      config: design?.templateConfig ?? event.template.default_config,
    },
    gallery: !design || design.sections.includes('GALLERY')
      ? galleryImages(event.gallery)
      : [],
  };
}

function hashPreviewToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class InvitationPreviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(eventId: string, userId: string, role: UserRole) {
    const event = await this.requireManager(eventId, userId, role);
    if (event.status !== EventStatus.DRAFT || event.orders.length > 0) {
      throw new ConflictException('Preview links are available only for unpaid drafts');
    }

    const token = `pv_${randomBytes(32).toString('base64url')}`;
    const tokenHash = hashPreviewToken(token);
    const expiresAt = new Date(Date.now() + PREVIEW_LIFETIME_MS);
    await this.prisma.invitationPreview.upsert({
      where: { eventId },
      create: { eventId, tokenHash, expiresAt },
      update: { tokenHash, expiresAt },
    });

    return { token, expiresAt, previewPath: `/api/v1/invitation-previews/${token}` };
  }

  async revoke(eventId: string, userId: string, role: UserRole) {
    await this.requireManager(eventId, userId, role);
    await this.prisma.invitationPreview.deleteMany({ where: { eventId } });
  }

  async open(token: string) {
    if (!/^pv_[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new NotFoundException('Preview link is invalid or no longer available');
    }
    const preview = await this.prisma.invitationPreview.findFirst({
      where: {
        tokenHash: hashPreviewToken(token),
        expiresAt: { gt: new Date() },
        event: { status: EventStatus.DRAFT, orders: { none: { status: OrderStatus.COMPLETED } } },
      },
      select: {
        expiresAt: true,
        event: { select: previewInvitationFields },
      },
    });
    if (!preview) throw new NotFoundException('Preview link is invalid or no longer available');
    const { event, expiresAt } = preview;

    return {
      isPreview: true,
      expiresAt,
      event: previewInvitationEvent(event, editableDraftDesign(event)),
    };
  }

  private async requireManager(eventId: string, userId: string, role: UserRole) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: {
        host_id: true, status: true,
        orders: { where: { status: OrderStatus.COMPLETED }, take: 1, select: { id: true } },
      },
    });
    if (!event) throw new NotFoundException('Event not found');
    if (event.host_id !== userId && role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('You do not own this event');
    }
    return event;
  }
}
