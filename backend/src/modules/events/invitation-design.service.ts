import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventStatus, Prisma, UserRole } from '@prisma/client';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { lockPlanEvent, requirePlanCapability } from '../billing/plan-policy';
import {
  designDefaults, designProfile, DESIGN_COLORS, DESIGN_TEXT_LIMITS, FEATURE_TEXT_LIMIT, isDesignTemplateSlug,
  storedInvitationDesign, type InvitationDesignSnapshot,
} from './invitation-design.config';
import { SaveInvitationDesignDto } from './dto/invitation-design.dto';
import { previewInvitationEvent, previewInvitationFields } from './invitation-previews.service';

@Injectable()
export class InvitationDesignService {
  constructor(private readonly prisma: PrismaService) {}

  async options(slugOrId: string) {
    const template = await this.prisma.template.findFirst({
      where: { is_active: true, ...(isUUID(slugOrId) ? { id: slugOrId } : { slug: slugOrId }) },
      select: { id: true, slug: true, default_config: true },
    });
    if (!template) throw new NotFoundException('Template not found');
    const slug = this.supportedSlug(template.slug);
    const profile = designProfile(slug);
    return {
      templateId: template.id, defaults: designDefaults(slug, template.default_config),
      fonts: profile.fonts, colorFields: DESIGN_COLORS,
      textLimits: { ...DESIGN_TEXT_LIMITS, ...(profile.featureText && { [profile.featureText.field]: FEATURE_TEXT_LIMIT }) },
      sections: profile.sections.map(id => ({ id, required: id === 'COVER', requiredCapability: id === 'GALLERY' ? 'PHOTO_GALLERY' : null })),
    };
  }

  async get(eventId: string, userId: string, role: UserRole) {
    return this.state(await this.load(this.prisma, eventId, userId, role));
  }

  async preview(eventId: string, userId: string, role: UserRole) {
    const event = await this.load(this.prisma, eventId, userId, role);
    const { draft, revision } = this.state(event);
    return { isPreview: true, revision, event: previewInvitationEvent(event, draft) };
  }

  async save(eventId: string, userId: string, role: UserRole, dto: SaveInvitationDesignDto) {
    return this.prisma.$transaction(async tx => {
      const event = await this.lockAndLoad(tx, eventId, userId, role);
      const state = this.state(event);
      this.assertRevision(state.revision, dto.expectedRevision);
      const profile = designProfile(state.draft.templateSlug);
      const invalidOption =
        (dto.font !== undefined && !profile.fonts.includes(dto.font)) ||
        (dto.sections !== undefined && dto.sections.some(section => !profile.sections.includes(section))) ||
        (dto.announcementText !== undefined && profile.featureText?.field !== 'announcementText') ||
        (dto.achievementText !== undefined && profile.featureText?.field !== 'achievementText');
      if (invalidOption) {
        throw new BadRequestException({
          message: 'The selected font, section or text field is unavailable for this template', error: 'DESIGN_OPTION_UNSUPPORTED',
        });
      }
      const draft: InvitationDesignSnapshot = {
        ...state.draft,
        heading: dto.heading ?? state.draft.heading,
        welcomeMessage: dto.welcomeMessage ?? state.draft.welcomeMessage,
        closingText: dto.closingText ?? state.draft.closingText,
        primaryColor: dto.primaryColor ?? state.draft.primaryColor,
        backgroundColor: dto.backgroundColor ?? state.draft.backgroundColor,
        textColor: dto.textColor ?? state.draft.textColor,
        font: dto.font ?? state.draft.font,
        sections: dto.sections ?? state.draft.sections,
        ...(dto.announcementText !== undefined && { announcementText: dto.announcementText }),
        ...(dto.achievementText !== undefined && { achievementText: dto.achievementText }),
      };
      if (!draft.sections.includes('COVER')) throw new BadRequestException('The COVER section is required');
      if (draft.sections.includes('GALLERY')) {
        await requirePlanCapability(tx, event, 'PHOTO_GALLERY', true);
      }
      const revision = state.revision + 1;
      await tx.invitationDesign.upsert({
        where: { eventId },
        create: { eventId, revision, draftConfig: draft },
        update: { revision, draftConfig: draft },
      });
      return { ...state, draft, revision };
    });
  }

  async publish(eventId: string, userId: string, role: UserRole, expectedRevision: number) {
    return this.prisma.$transaction(async tx => {
      const event = await this.lockAndLoad(tx, eventId, userId, role);
      if (event.status !== EventStatus.PUBLISHED) {
        throw new ConflictException('First publication happens through the existing checkout approval');
      }
      const state = this.state(event);
      this.assertRevision(state.revision, expectedRevision);
      if (!event.invitationDesign) throw new ConflictException('Save a design draft before publishing it');
      if (state.publishedRevision === state.revision) return state;
      if (state.draft.sections.includes('GALLERY')) await requirePlanCapability(tx, event, 'PHOTO_GALLERY');
      await tx.invitationDesign.update({
        where: { eventId },
        data: { publishedRevision: state.revision, publishedConfig: state.draft },
      });
      return { ...state, publishedRevision: state.revision, published: state.draft };
    });
  }

  private async load(db: Prisma.TransactionClient, eventId: string, userId: string, role: UserRole) {
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true, host_id: true, status: true, expires_at: true, legacy_plan_access: true, ...previewInvitationFields },
    });
    if (!event) throw new NotFoundException('Event not found');
    if (event.host_id !== userId && role !== UserRole.ADMIN && role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('You do not own this event');
    }
    return { ...event, designSlug: this.supportedSlug(event.template.slug) };
  }

  private async lockAndLoad(tx: Prisma.TransactionClient, eventId: string, userId: string, role: UserRole) {
    await this.load(tx, eventId, userId, role);
    await lockPlanEvent(tx, eventId);
    const event = await this.load(tx, eventId, userId, role);
    if ((event.status !== EventStatus.DRAFT && event.status !== EventStatus.PUBLISHED) ||
        (event.status === EventStatus.PUBLISHED && event.expires_at && event.expires_at <= new Date())) {
      throw new ConflictException('Only a draft or active published event can be edited');
    }
    return event;
  }

  private state(event: Awaited<ReturnType<InvitationDesignService['load']>>) {
    const design = event.invitationDesign;
    return {
      revision: design?.revision ?? 0,
      publishedRevision: design?.publishedRevision ?? null,
      eventStatus: event.status,
      draft: storedInvitationDesign(design?.draftConfig) ?? designDefaults(event.designSlug, event.template.default_config, event.event_title),
      published: storedInvitationDesign(design?.publishedConfig),
    };
  }

  private assertRevision(currentRevision: number, expectedRevision: number) {
    if (currentRevision !== expectedRevision) {
      throw new ConflictException({ message: 'Design changed. Reload the draft and preview it again.', error: 'DESIGN_REVISION_CONFLICT' });
    }
  }

  private supportedSlug(slug: string) {
    if (!isDesignTemplateSlug(slug)) {
      throw new BadRequestException({ message: 'This template is not supported by the design editor', error: 'DESIGN_TEMPLATE_UNSUPPORTED' });
    }
    return slug;
  }
}
