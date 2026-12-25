import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../core/cache/cache.service';
import { EventStatus, GuestStatus, Prisma, RsvpQuestionType, type Guest, type UserRole } from '@prisma/client';
import { SubmitRsvpDto, CreateWishDto } from '../dto';
import { RsvpAnswerDto } from '../dto/rsvp-question.dto';
import { lockPlanEvent } from '../../billing/plan-policy';
import { getCoordinatorAccess } from './event-coordinator-access';
import { storedInvitationDesign } from '../../events/invitation-design.config';
import { publishedGallery } from '../../events/invitation-gallery.snapshot';

@Injectable()
export class RsvpService {
  private readonly logger = new Logger(RsvpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cacheService: CacheService,
  ) {}

  private async requirePublishedGuest(token: string, db: Prisma.TransactionClient = this.prisma) {
    const guest = await db.guest.findUnique({
      where: { invitation_token: token },
      include: { event: { select: { status: true, expires_at: true, rsvp_reply_deadline: true } } },
    });
    if (guest?.event.status === EventStatus.CANCELLED) {
      throw new ConflictException({ message: 'This event was cancelled', error: 'EVENT_CANCELLED' });
    }
    if (!guest || guest.event.status !== EventStatus.PUBLISHED ||
      (guest.event.expires_at && guest.event.expires_at < new Date())) {
      throw new NotFoundException('Invitation not found or expired');
    }
    return guest;
  }

  /**
   * Fetches public invitation details by secret token for rendering the invitation page.
   */
  async getInvitationByToken(token: string) {
    const guest = await this.prisma.$transaction(tx => tx.guest.findUnique({
      where: { invitation_token: token },
      include: {
        table: { select: { name: true } },
        rsvpAnswers: {
          where: { question: { archivedAt: null } },
          orderBy: { questionId: 'asc' },
          select: { questionId: true, value: true },
        },
        event: {
          include: {
            template: true,
            invitationDesign: { select: { publishedConfig: true } },
            cancellation: { select: { confirmedAt: true, message: true } },
            rsvpQuestions: {
              where: { archivedAt: null },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: { id: true, label: true, type: true, required: true, options: true },
            },
          },
        },
      },
    }), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    if (!guest) {
      throw new NotFoundException('Invitation not found or invalid token');
    }

    const { event } = guest;
    const cancelled = event.status === EventStatus.CANCELLED;
    if (!cancelled && (event.status !== EventStatus.PUBLISHED || (event.expires_at && event.expires_at < new Date()))) {
      throw new NotFoundException('Invitation not found or expired');
    }
    const design = storedInvitationDesign(event.invitationDesign?.publishedConfig);

    return {
      guest: {
        id: guest.id,
        name: guest.guest_name,
        status: guest.status,
        companionsAllowed: guest.companions_allowed,
        companionsConfirmed: guest.companions_confirmed,
        table: guest.table?.name || null,
        rsvpAnswers: guest.rsvpAnswers,
      },
      event: {
        id: event.id,
        title: event.event_title,
        date: event.event_date,
        timeZone: event.time_zone,
        status: event.status,
        rsvpOpen: !cancelled && (!event.rsvp_reply_deadline || event.rsvp_reply_deadline > new Date()),
        cancellation: cancelled && event.cancellation ? {
          cancelledAt: event.cancellation.confirmedAt, message: event.cancellation.message,
        } : null,
        rsvpDeadline: event.rsvp_reply_deadline ?? null,
        rsvpQuestions: event.rsvpQuestions,
        locationName: event.location_name,
        locationCoordinates: event.location_coordinates,
        locationUrl: event.location_url,
        musicUrl: event.music_url ?? (event.music_published_revision ? null : design?.templateMusicUrl ?? null),
        customConfig: event.custom_config,
        coverImageUrl: event.cover_published_url ?? design?.templateCoverImageUrl ?? null,
        design,
        template: {
          slug: design?.templateSlug ?? event.template.slug,
          category: design?.templateCategory ?? event.template.category,
          previewImageUrl: design?.templatePreviewImageUrl === undefined
            ? event.template.preview_image_url ?? null : design.templatePreviewImageUrl,
          config: design?.templateConfig ?? event.template.default_config,
        },
        gallery: !design || design.sections.includes('GALLERY') ? publishedGallery(event.gallery_published) : [],
      },
    };
  }

  /**
   * Submits or updates guest RSVP decision (ACCEPTED / DECLINED).
   */
  async submitRsvp(token: string, dto: SubmitRsvpDto) {
    let result;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const guest = await this.requirePublishedGuest(token, tx);
        await lockPlanEvent(tx, guest.event_id);
        this.assertReplyDeadline(guest.event.rsvp_reply_deadline);
        return this.saveRsvp(tx, guest, dto);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2025', 'P2034'].includes(error.code)) {
        const current = await this.requirePublishedGuest(token);
        this.assertReplyDeadline(current.event.rsvp_reply_deadline);
        throw new ConflictException('RSVP changed while saving. Please try again.');
      }
      throw error;
    }

    return this.rsvpResponse(result, token, dto.status === 'ACCEPTED' ? 'Thank you! Your attendance is confirmed.' : 'Thank you for letting us know.');
  }

  async recordRsvp(eventId: string, guestId: string, actorId: string, role: UserRole, dto: SubmitRsvpDto) {
    await getCoordinatorAccess(this.prisma, eventId, actorId, role, 'RSVP_WRITE');
    try {
      const result = await this.prisma.$transaction(async tx => {
        await lockPlanEvent(tx, eventId);
        const { event } = await getCoordinatorAccess(tx, eventId, actorId, role, 'RSVP_WRITE');
        if (event.status === EventStatus.CANCELLED) {
          throw new ConflictException({ message: 'This event was cancelled', error: 'EVENT_CANCELLED' });
        }
        if (event.status !== EventStatus.PUBLISHED || (event.expires_at && event.expires_at <= new Date())) {
          throw new BadRequestException('RSVP requires a published, unexpired event');
        }
        this.assertReplyDeadline(event.rsvp_reply_deadline);
        const guest = await tx.guest.findFirst({ where: { id: guestId, event_id: eventId } });
        if (!guest) throw new NotFoundException('Guest not found for this event');
        if (guest.checked_in && dto.status !== GuestStatus.ACCEPTED) {
          throw new ConflictException('Cannot decline an RSVP for a checked-in guest');
        }
        const saved = await this.saveRsvp(tx, guest, dto);
        await tx.auditLog.create({
          data: {
            actor_id: actorId, action: 'EVENT_RSVP_RECORDED', entity_type: 'EVENT', entity_id: eventId,
            old_values: { guestId, status: guest.status, companionsConfirmed: guest.companions_confirmed },
            new_values: { guestId, status: saved.updated.status, companionsConfirmed: saved.updated.companions_confirmed },
          },
        });
        return saved;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return this.rsvpResponse(result, result.updated.invitation_token, 'Guest RSVP recorded');
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2025', 'P2034'].includes(error.code)) {
        throw new ConflictException('RSVP or access changed while saving. Reload and try again.');
      }
      throw error;
    }
  }

  private async saveRsvp(tx: Prisma.TransactionClient, guest: Guest, dto: SubmitRsvpDto) {
    const accepted = dto.status === GuestStatus.ACCEPTED;
    const confirmed = dto.companionsConfirmed ?? 0;
    if (confirmed > guest.companions_allowed) {
      throw new BadRequestException(`Confirmed companions (${confirmed}) cannot exceed allowed limit (${guest.companions_allowed})`);
    }
    if (!accepted && dto.answers?.length) {
      throw new BadRequestException('RSVP answers are accepted only when confirming attendance');
    }
    if (guest.table_id && accepted) {
      const table = await tx.eventTable.findUnique({ where: { id: guest.table_id } });
      if (!table) throw new BadRequestException('Assigned table no longer exists');
      const others = await tx.guest.findMany({
        where: { table_id: guest.table_id, id: { not: guest.id } },
        select: { companions_confirmed: true },
      });
      const occupied = others.reduce((sum, item) => sum + 1 + item.companions_confirmed, 0);
      if (occupied + 1 + confirmed > table.capacity) throw new BadRequestException('Assigned table capacity exceeded');
    }

    const answers = accepted ? await this.validateAnswers(tx, guest.event_id, guest.id, dto.answers) : [];
    const now = new Date();
    const updated = await tx.guest.update({
      where: {
        id: guest.id,
        event: {
          status: EventStatus.PUBLISHED,
          AND: [
            { OR: [{ expires_at: null }, { expires_at: { gt: now } }] },
            { OR: [{ rsvp_reply_deadline: null }, { rsvp_reply_deadline: { gt: now } }] },
          ],
        },
      },
      data: {
        status: dto.status,
        companions_confirmed: accepted ? confirmed : 0,
        notes: dto.notes ? `${guest.notes ? `${guest.notes} | ` : ''}RSVP: ${dto.notes}` : guest.notes,
      },
    });

    if (!accepted || dto.answers !== undefined) {
      await tx.rsvpAnswer.deleteMany({
        where: { guestId: guest.id, question: { eventId: guest.event_id, archivedAt: null } },
      });
      if (answers.length) {
        await tx.rsvpAnswer.createMany({ data: answers.map((answer) => ({ ...answer, guestId: guest.id })) });
      }
    }
    return { updated, answers, eventId: guest.event_id };
  }


  private async rsvpResponse(result: Awaited<ReturnType<RsvpService['saveRsvp']>>, token: string, message: string) {
    await this.cacheService.delete(`invitation:token:${token}`);
    await this.cacheService.invalidatePrefix(`event:rsvp:${result.eventId}`);

    const { updated, answers } = result;
    return {
      message,
      guest: {
        id: updated.id,
        name: updated.guest_name,
        status: updated.status,
        companionsConfirmed: updated.companions_confirmed,
        rsvpAnswers: answers,
      },
    };
  }

  private async validateAnswers(db: Prisma.TransactionClient, eventId: string, guestId: string, submitted?: RsvpAnswerDto[]) {
    const questions = await db.rsvpQuestion.findMany({
      where: { eventId, archivedAt: null },
      select: { id: true, type: true, required: true, options: true },
    });
    const source = submitted ?? await db.rsvpAnswer.findMany({
      where: { guestId, question: { eventId, archivedAt: null } },
      select: { questionId: true, value: true },
      orderBy: { questionId: 'asc' },
    });
    const byId = new Map(questions.map((question) => [question.id, question]));
    const seen = new Set<string>();
    const answers = source.map(({ questionId, value }) => {
      const id = questionId.toLowerCase();
      const question = byId.get(id);
      if (!question || seen.has(id)) throw new BadRequestException('Answers must reference distinct active questions in this event');
      const normalized = value.trim();
      if (!normalized ||
          (question.type === RsvpQuestionType.SINGLE_CHOICE && !question.options.includes(normalized)) ||
          (question.type === RsvpQuestionType.YES_NO && normalized !== 'yes' && normalized !== 'no')) {
        throw new BadRequestException(`Invalid answer for RSVP question ${id}`);
      }
      seen.add(id);
      return { questionId: id, value: normalized };
    });
    const missing = questions.find((question) => question.required && !seen.has(question.id));
    if (missing) throw new BadRequestException(`An answer is required for RSVP question ${missing.id}`);
    return answers;
  }

  private assertReplyDeadline(deadline: Date | null) {
    if (deadline && deadline <= new Date()) {
      throw new ConflictException('The RSVP reply deadline has passed');
    }
  }

  /**
   * Posts a congratulatory wish from a guest into the digital guestbook.
   */
  async submitWish(token: string, dto: CreateWishDto) {
    const guest = await this.requirePublishedGuest(token);

    const wish = await this.prisma.guestWish.create({
      data: {
        event_id: guest.event_id,
        guest_id: guest.id,
        author_name: dto.authorName.trim(),
        message: dto.message.trim(),
        is_approved: true, // Auto-approved by default
      },
    });

    return {
      message: 'Your wish has been published to the guestbook!',
      wish: {
        id: wish.id,
        authorName: wish.author_name,
        message: wish.message,
        createdAt: wish.createdAt,
      },
    };
  }

  /**
   * Retrieves all approved guestbook wishes for this invitation's event.
   */
  async getEventWishes(token: string) {
    const guest = await this.requirePublishedGuest(token);

    const wishes = await this.prisma.guestWish.findMany({
      where: {
        event_id: guest.event_id,
        is_approved: true,
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        author_name: true,
        message: true,
        createdAt: true,
      },
    });

    return wishes;
  }
}
