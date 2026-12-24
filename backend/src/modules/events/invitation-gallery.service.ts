import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventStatus, type Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { assertGalleryFits, eventGalleryLimit, lockPlanEvent } from '../billing/plan-policy';
import { MediaService } from '../media/media.service';
import { galleryImages, galleryRows, publishedGallery, readDraftGallery } from './invitation-gallery.snapshot';

@Injectable()
export class InvitationGalleryService {
  constructor(private readonly prisma: PrismaService, private readonly media: MediaService) {}

  async get(eventId: string, userId: string, role: UserRole) {
    return this.prisma.$transaction(async tx => {
      const event = await this.load(tx, eventId, userId, role);
      const limit = await eventGalleryLimit(tx, event);
      return {
        revision: event.gallery_revision, publishedRevision: event.gallery_published_revision, limit,
        draft: galleryImages(event.gallery), published: publishedGallery(event.gallery_published),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async upload(eventId: string, userId: string, role: UserRole, expectedRevision: number, body: Buffer, mimeType?: string) {
    const current = await this.load(this.prisma, eventId, userId, role);
    this.assertEditable(current, expectedRevision);
    assertGalleryFits(current.gallery.length + 1, await eventGalleryLimit(this.prisma, current));
    const file = await this.media.uploadInvitationGalleryImage(eventId, body, mimeType);
    try {
      return await this.edit(eventId, userId, role, expectedRevision, async (tx, event) => {
        assertGalleryFits(event.gallery.length + 1, await eventGalleryLimit(tx, event));
        let order = (event.gallery.at(-1)?.display_order ?? -1) + 1;
        if (order > 2_147_483_647) {
          await Promise.all(event.gallery.map(({ id }, display_order) => tx.eventGallery.update({
            where: { id, event_id: eventId }, data: { display_order },
          })));
          order = event.gallery.length;
        }
        await tx.eventGallery.create({
          data: { event_id: eventId, image_url: file.url, display_order: order },
        });
      });
    } catch (error) {
      if (error instanceof ConflictException || error instanceof BadRequestException ||
          error instanceof NotFoundException || error instanceof ForbiddenException) {
        await this.media.discardEventMedia(file.key);
      }
      throw error;
    }
  }

  async reorder(eventId: string, userId: string, role: UserRole, expectedRevision: number, imageIds: string[]) {
    return this.edit(eventId, userId, role, expectedRevision, async (tx, event) => {
      const ids = imageIds.map(id => id.toLowerCase());
      const known = new Set(event.gallery.map(image => image.id));
      if (ids.length !== known.size || new Set(ids).size !== known.size || ids.some(id => !known.has(id))) {
        throw new BadRequestException({ message: 'Send every draft image ID exactly once', error: 'GALLERY_ORDER_INVALID' });
      }
      await Promise.all(ids.map((id, display_order) => tx.eventGallery.update({
        where: { id, event_id: eventId }, data: { display_order },
      })));
    });
  }

  async remove(eventId: string, imageId: string, userId: string, role: UserRole, expectedRevision: number) {
    return this.edit(eventId, userId, role, expectedRevision, async tx => {
      const deleted = await tx.eventGallery.deleteMany({ where: { id: imageId, event_id: eventId } });
      if (!deleted.count) throw new NotFoundException('Gallery image not found in this draft');
    });
  }

  async publish(eventId: string, userId: string, role: UserRole, expectedRevision: number) {
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const event = await this.load(tx, eventId, userId, role);
      this.assertEditable(event, expectedRevision);
      if (event.status !== EventStatus.PUBLISHED) throw new ConflictException('First publication requires checkout approval');
      if (event.gallery_published_revision !== expectedRevision) {
        assertGalleryFits(event.gallery.length, await eventGalleryLimit(tx, event));
        await tx.event.update({
          where: { id: eventId },
          data: { gallery_published: galleryImages(event.gallery), gallery_published_revision: expectedRevision },
        });
      }
      return { revision: expectedRevision, images: galleryImages(event.gallery) };
    });
  }

  private async edit(
    eventId: string, userId: string, role: UserRole, expectedRevision: number,
    mutate: (tx: Prisma.TransactionClient, event: Awaited<ReturnType<InvitationGalleryService['load']>>) => Promise<void>,
  ) {
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const event = await this.load(tx, eventId, userId, role);
      this.assertEditable(event, expectedRevision);
      await mutate(tx, event);
      const { gallery_revision } = await tx.event.update({
        where: { id: eventId }, data: { gallery_revision: { increment: 1 } }, select: { gallery_revision: true },
      });
      return { revision: gallery_revision, images: await readDraftGallery(tx, eventId) };
    });
  }

  private async load(db: Prisma.TransactionClient, eventId: string, userId: string, role: UserRole) {
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: {
        id: true, host_id: true, status: true, expires_at: true, legacy_plan_access: true, gallery: galleryRows,
        gallery_revision: true, gallery_published_revision: true, gallery_published: true,
      },
    });
    if (!event) throw new NotFoundException('Event not found');
    if (event.host_id !== userId && role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('You do not own this event');
    }
    return event;
  }

  private assertEditable(event: Awaited<ReturnType<InvitationGalleryService['load']>>, expectedRevision: number) {
    assertGalleryEditable(event);
    if (event.gallery_revision !== expectedRevision) {
      throw new ConflictException({ message: 'Gallery changed. Reload and preview it again.', error: 'GALLERY_REVISION_CONFLICT' });
    }
  }
}

export function assertGalleryEditable(event: { status: EventStatus; expires_at: Date | null }) {
  if ((event.status !== EventStatus.DRAFT && event.status !== EventStatus.PUBLISHED) ||
      (event.status === EventStatus.PUBLISHED && event.expires_at && event.expires_at <= new Date())) {
    throw new ConflictException('Only a draft or active published event can be edited');
  }
}
