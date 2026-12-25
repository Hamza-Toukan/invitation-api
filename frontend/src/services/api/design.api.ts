import { apiClient, unwrapData } from './client';
import type { PublicEventInfo } from './invitations.api';

export type TemplateCoverLayout = 'FULL_BLEED' | 'EDITORIAL_SPLIT' | 'FRAMED' | 'ARCH';
export type TemplateCoverOverlay = 'NONE' | 'DARK' | 'LIGHT';
export type TemplateImageFocus = 'TOP' | 'CENTER' | 'BOTTOM';
export type TemplateOrnament = 'NONE' | 'BOTANICAL' | 'CLASSIC' | 'GEOMETRIC';

export interface TemplatePresentation {
  coverLayout: TemplateCoverLayout;
  coverOverlay: TemplateCoverOverlay;
  imageFocus: TemplateImageFocus;
  ornament: TemplateOrnament;
}

export interface InvitationDesign {
  heading: string;
  welcomeMessage: string;
  closingText: string;
  announcementText?: string;
  achievementText?: string;
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  font: string;
  sections: string[];
  presentation?: TemplatePresentation | null;
}

interface DesignState {
  draft: InvitationDesign;
  revision: number;
}

export interface PreviewEvent extends Omit<PublicEventInfo, 'id' | 'locationName'> {
  locationName: string | null;
  coverImageUrl: string | null;
  design: InvitationDesign | null;
}

export interface FullPreviewRsvpQuestion {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
}

export interface FullPreviewEvent extends PreviewEvent {
  rsvpDeadline: string | null;
  rsvpQuestions: FullPreviewRsvpQuestion[];
}

export interface FullPreviewResponse {
  isPreview: boolean;
  canPublish: boolean;
  previewVersion: string;
  event: FullPreviewEvent;
}

export interface PublishAllResponse {
  eventId: string;
  previewVersion: string;
}

interface PreviewLink {
  token: string;
  expiresAt: string;
}

export const designApi = {
  async load(eventId: string) {
    return unwrapData<DesignState>(
      await apiClient.get(`/events/${encodeURIComponent(eventId)}/design`),
    );
  },
  async options(slug: string) {
    return unwrapData<{
      sections: { id: string; required: boolean }[];
      fonts: string[];
      textLimits: Record<string, number>;
    }>(await apiClient.get(`/templates/${encodeURIComponent(slug)}/design-options`));
  },
  async save(eventId: string, expectedRevision: number, draft: Partial<InvitationDesign>) {
    return unwrapData<DesignState>(
      await apiClient.patch(`/events/${encodeURIComponent(eventId)}/design`, {
        ...draft,
        expectedRevision,
      }),
    );
  },
  async createPreview(eventId: string) {
    return unwrapData<PreviewLink>(
      await apiClient.post(`/events/${encodeURIComponent(eventId)}/preview`),
    );
  },
  async openHostPreview(eventId: string) {
    return unwrapData<{ event: PreviewEvent }>(
      await apiClient.get(`/events/${encodeURIComponent(eventId)}/design/preview`),
    ).event;
  },
  async openFullPreview(eventId: string): Promise<FullPreviewResponse> {
    return unwrapData<FullPreviewResponse>(
      await apiClient.get(`/events/${encodeURIComponent(eventId)}/design/full-preview`),
    );
  },
  async publishAll(eventId: string, previewVersion: string): Promise<PublishAllResponse> {
    return unwrapData<PublishAllResponse>(
      await apiClient.post(`/events/${encodeURIComponent(eventId)}/design/publish-all`, {
        previewVersion,
      }),
    );
  },
  async openPreview(token: string) {
    return unwrapData<{ event: PreviewEvent }>(
      await apiClient.get(`/invitation-previews/${encodeURIComponent(token)}`),
    ).event;
  },
};
