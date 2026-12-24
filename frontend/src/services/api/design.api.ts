import { apiClient } from './client';
import type { PublicEventInfo } from './invitations.api';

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

interface PreviewLink {
  token: string;
  expiresAt: string;
}

export const designApi = {
  async load(eventId: string) {
    return (await apiClient.get<{ data: DesignState }>(`/events/${eventId}/design`)).data;
  },
  async options(slug: string) {
    return (await apiClient.get<{ data: { sections: {id: string; required: boolean}[]; fonts: string[]; textLimits: Record<string, number> } }>(
      `/templates/${encodeURIComponent(slug)}/design-options`,
    )).data;
  },
  async save(eventId: string, expectedRevision: number, draft: Partial<InvitationDesign>) {
    return (await apiClient.patch<{ data: DesignState }>(`/events/${eventId}/design`, {
      ...draft, expectedRevision,
    })).data;
  },
  async createPreview(eventId: string) {
    return (await apiClient.post<{ data: PreviewLink }>(`/events/${eventId}/preview`)).data;
  },
  async openHostPreview(eventId: string) {
    return (await apiClient.get<{ data: { event: PreviewEvent } }>(
      `/events/${encodeURIComponent(eventId)}/design/preview`,
    )).data.event;
  },
  async openPreview(token: string) {
    return (await apiClient.get<{ data: { event: PreviewEvent } }>(
      `/invitation-previews/${encodeURIComponent(token)}`,
    )).data.event;
  },
};
