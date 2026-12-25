import { apiClient, unwrapData } from './client';
import type { TemplateCategory } from '../types';
import type { PreviewEvent } from './design.api';

export interface CatalogTemplate {
  id: string;
  name: string;
  nameAr: string;
  nameEn: string;
  subtitleAr: string | null;
  subtitleEn: string | null;
  slug: string;
  category: TemplateCategory;
  previewImageUrl: string | null;
  preview_image_url: string | null;
  defaultCoverUrl: string | null;
  defaultMusicUrl: string | null;
  previewPath: string;
  default_config?: Record<string, unknown> | null;
}

export interface TemplatePreviewResponse {
  isPreview: boolean;
  rsvpOpen: boolean;
  event: PreviewEvent;
}

function normalizeTemplatePreviewPath(slugOrIdOrPath: string): string {
  const trimmed = slugOrIdOrPath.trim();
  if (trimmed.startsWith('/api/v1/')) {
    return trimmed.slice('/api/v1'.length);
  }
  if (trimmed.startsWith('/templates/')) {
    return trimmed;
  }
  return `/templates/${encodeURIComponent(trimmed)}/preview`;
}

export const templatesApi = {
  async list(category?: TemplateCategory): Promise<CatalogTemplate[]> {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    const data = unwrapData<CatalogTemplate[]>(await apiClient.get(`/templates${query}`));
    return Array.isArray(data) ? data : [];
  },

  async get(slugOrId: string): Promise<CatalogTemplate> {
    return unwrapData<CatalogTemplate>(
      await apiClient.get(`/templates/${encodeURIComponent(slugOrId)}`),
    );
  },

  async preview(slugOrIdOrPath: string): Promise<TemplatePreviewResponse> {
    return unwrapData<TemplatePreviewResponse>(
      await apiClient.get(normalizeTemplatePreviewPath(slugOrIdOrPath)),
    );
  },
};
