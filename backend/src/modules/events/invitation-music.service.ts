import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventStatus, type Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { lockPlanEvent } from '../billing/plan-policy';
import { MediaService } from '../media/media.service';
import { storedInvitationDesign } from './invitation-design.config';

const musicFields = {
  status: true,
  music_url: true, music_draft_url: true, music_draft_track_id: true, music_revision: true, music_published_revision: true,
  template: { select: { musicAsset: { select: { url: true } } } },
  invitationDesign: { select: { draftConfig: true, publishedConfig: true } },
} satisfies Prisma.EventSelect;

export function draftMusicUrl(event: { music_url: string | null; music_draft_url: string | null; music_revision: number }) {
  return event.music_revision > 0 ? event.music_draft_url : event.music_url;
}

function musicState(event: Prisma.EventGetPayload<{ select: typeof musicFields }>) {
  const draft = storedInvitationDesign(event.invitationDesign?.draftConfig);
  const published = storedInvitationDesign(event.invitationDesign?.publishedConfig);
  const draftDefault = draft ? draft.templateMusicUrl ?? null : event.template?.musicAsset?.url ?? null;
  const publishedUrl = event.music_url ?? (event.music_published_revision ? null : published?.templateMusicUrl ?? null);
  return {
    revision: event.music_revision, draftUrl: draftMusicUrl(event) ?? (event.music_revision ? null : draftDefault),
    draftTrackId: event.music_draft_track_id,
    publishedRevision: event.music_published_revision,
    publishedUrl: event.status === EventStatus.DRAFT ? null : publishedUrl,
  };
}

@Injectable()
export class InvitationMusicService {
  constructor(private readonly prisma: PrismaService, private readonly media: MediaService) {}

  async get(eventId: string, userId: string, role: UserRole) {
    return musicState(await this.load(this.prisma, eventId, userId, role));
  }

  async select(eventId: string, userId: string, role: UserRole, expectedRevision: number, trackId: string | null) {
    return this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      this.assertEditable(await this.load(tx, eventId, userId, role), expectedRevision);
      const track = trackId === null ? null : await tx.audioLibrary.findFirst({
        where: { id: trackId, is_active: true }, select: { id: true, file_url: true },
      });
      if (trackId !== null && !track) throw new NotFoundException('Active audio track not found');
      return this.saveDraft(tx, eventId, track?.file_url ?? null, track?.id ?? null);
    });
  }

  async upload(eventId: string, userId: string, role: UserRole, expectedRevision: number, body: Buffer, mimeType?: string) {
    this.assertEditable(await this.load(this.prisma, eventId, userId, role), expectedRevision);
    const file = await this.media.uploadInvitationMusic(eventId, body, mimeType);
    try {
      return await this.prisma.$transaction(async tx => {
        await lockPlanEvent(tx, eventId);
        this.assertEditable(await this.load(tx, eventId, userId, role), expectedRevision);
        return this.saveDraft(tx, eventId, file.url, null);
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
      if (!event.music_revision) throw new ConflictException('Save a music choice first');
      if (event.music_published_revision === event.music_revision) return musicState(event);
      return musicState(await tx.event.update({
        where: { id: eventId }, select: musicFields,
        data: { music_url: event.music_draft_url, music_published_revision: event.music_revision },
      }));
    });
  }

  private async saveDraft(tx: Prisma.TransactionClient, eventId: string, url: string | null, trackId: string | null) {
    return musicState(await tx.event.update({
      where: { id: eventId }, select: musicFields,
      data: { music_draft_url: url, music_draft_track_id: trackId, music_revision: { increment: 1 } },
    }));
  }

  private async load(db: Prisma.TransactionClient, eventId: string, userId: string, role: UserRole) {
    const event = await db.event.findUnique({
      where: { id: eventId }, select: { ...musicFields, expires_at: true, host_id: true },
    });
    if (!event) throw new NotFoundException('Event not found');
    if (event.host_id !== userId && role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('You do not own this event');
    }
    return event;
  }

  private assertEditable(event: Awaited<ReturnType<InvitationMusicService['load']>>, expectedRevision: number) {
    if ((event.status !== EventStatus.DRAFT && event.status !== EventStatus.PUBLISHED) ||
        (event.status === EventStatus.PUBLISHED && event.expires_at && event.expires_at <= new Date())) {
      throw new ConflictException('Only a draft or active published event can be edited');
    }
    if (event.music_revision !== expectedRevision) {
      throw new ConflictException({ message: 'Music changed. Reload and preview it again.', error: 'MUSIC_REVISION_CONFLICT' });
    }
  }
}
