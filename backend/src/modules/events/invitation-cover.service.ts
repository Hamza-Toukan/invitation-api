import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventStatus, type Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { lockPlanEvent } from '../billing/plan-policy';
import { MediaService } from '../media/media.service';
import { storedInvitationDesign } from './invitation-design.config';

const coverFields = {
  status: true,
  cover_draft_url: true, cover_published_url: true, cover_revision: true, cover_published_revision: true,
  template: { select: { coverAsset: { select: { url: true } } } },
  invitationDesign: { select: { draftConfig: true, publishedConfig: true } },
} satisfies Prisma.EventSelect;

function coverState(event: Prisma.EventGetPayload<{ select: typeof coverFields }>) {
  const draft = storedInvitationDesign(event.invitationDesign?.draftConfig);
  const published = storedInvitationDesign(event.invitationDesign?.publishedConfig);
  const draftDefault = draft ? draft.templateCoverImageUrl ?? null : event.template?.coverAsset?.url ?? null;
  return {
    revision: event.cover_revision, draftUrl: event.cover_draft_url ?? draftDefault,
    publishedRevision: event.cover_published_revision,
    publishedUrl: event.status === EventStatus.DRAFT ? null : event.cover_published_url ?? published?.templateCoverImageUrl ?? null,
  };
}

@Injectable()
export class InvitationCoverService {
  constructor(private readonly prisma: PrismaService, private readonly media: MediaService) {}

  async get(eventId: string, userId: string, role: UserRole) {
    return coverState(await this.load(this.prisma, eventId, userId, role));
  }

  async upload(eventId: string, userId: string, role: UserRole, expectedRevision: number, body: Buffer, mimeType?: string) {
    this.assertEditable(await this.load(this.prisma, eventId, userId, role), expectedRevision);
    const file = await this.media.uploadInvitationCover(eventId, body, mimeType);
    try {
      return await this.prisma.$transaction(async tx => {
        await lockPlanEvent(tx, eventId);
        this.assertEditable(await this.load(tx, eventId, userId, role), expectedRevision);
        return coverState(await tx.event.update({
          where: { id: eventId }, select: coverFields,
          data: { cover_draft_url: file.url, cover_revision: { increment: 1 } },
        }));
      });
    } catch (error) {
      if (error instanceof ConflictException || error instanceof NotFoundException || error instanceof ForbiddenException) {
        await this.media.discardEventMedia(file.key);
      }
      throw error;
    }
  }

  async publish(eventId: string, userId: string, role: UserRole, expectedRevision: number) {
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const event = await this.load(tx, eventId, userId, role);
      this.assertEditable(event, expectedRevision);
      if (event.status !== EventStatus.PUBLISHED) throw new ConflictException('First publication requires checkout approval');
      if (!event.cover_draft_url) throw new ConflictException('Upload a cover image first');
      if (event.cover_published_revision === event.cover_revision) return coverState(event);
      return coverState(await tx.event.update({
        where: { id: eventId }, select: coverFields,
        data: { cover_published_url: event.cover_draft_url, cover_published_revision: event.cover_revision },
      }));
    });
  }

  private async load(db: Prisma.TransactionClient, eventId: string, userId: string, role: UserRole) {
    const event = await db.event.findUnique({
      where: { id: eventId }, select: { ...coverFields, expires_at: true, host_id: true },
    });
    if (!event) throw new NotFoundException('Event not found');
    if (event.host_id !== userId && role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('You do not own this event');
    }
    return event;
  }

  private assertEditable(event: Awaited<ReturnType<InvitationCoverService['load']>>, expectedRevision: number) {
    if ((event.status !== EventStatus.DRAFT && event.status !== EventStatus.PUBLISHED) ||
        (event.status === EventStatus.PUBLISHED && event.expires_at && event.expires_at <= new Date())) {
      throw new ConflictException('Only a draft or active published event can be edited');
    }
    if (event.cover_revision !== expectedRevision) {
      throw new ConflictException({ message: 'Cover changed. Reload and preview it again.', error: 'COVER_REVISION_CONFLICT' });
    }
  }
}
