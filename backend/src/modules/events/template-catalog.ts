import type { FastifyRequest } from 'fastify';
import type { Prisma } from '@prisma/client';
import { audioPlaybackUrl } from './bundled-audio';

export const TEMPLATE_IMAGE_PREFIX = '/api/v1/templates/assets/';

export const templateMediaFields = {
  previewAsset: { select: { url: true } },
  coverAsset: { select: { url: true } },
  musicAsset: { select: { url: true } },
} satisfies Prisma.TemplateSelect;

export type TemplateMedia = Partial<Prisma.TemplateGetPayload<{ select: typeof templateMediaFields }>>;

export function templateMediaUrls(template: TemplateMedia & { preview_image_url: string | null }) {
  return {
    previewImageUrl: template.previewAsset?.url ?? template.preview_image_url,
    defaultCoverUrl: template.coverAsset?.url ?? null,
    defaultMusicUrl: template.musicAsset?.url ?? null,
  };
}

export const BUILT_IN_TEMPLATE_CATALOG = new Map([
  ['classic-royal-wedding', {
    nameAr: 'الزفاف الملكي الكلاسيكي', nameEn: 'Classic Royal Wedding',
    sampleTitle: 'زفاف سارة وعمر',
  }],
  ['modern-floral-engagement', {
    nameAr: 'الخطوبة بالزهور العصرية', nameEn: 'Modern Floral Engagement',
    sampleTitle: 'خطوبة ليان وآدم',
  }],
  ['golden-excellence-graduation', {
    nameAr: 'التخرّج بالتميز الذهبي', nameEn: 'Golden Excellence Graduation',
    sampleTitle: 'حفل تخرّج نور',
  }],
]);

export function templateAssetUrl(path: string | null, request: FastifyRequest) {
  if (!path?.startsWith(TEMPLATE_IMAGE_PREFIX)) return path;
  const origin = process.env.PUBLIC_API_ORIGIN?.trim() || `${request.protocol}://${request.host}`;
  return new URL(path, origin).href;
}

export function invitationMediaUrls<T extends {
  musicUrl: string | null;
  template: { previewImageUrl: string | null };
}>(event: T, request: FastifyRequest) {
  return {
    ...event,
    musicUrl: audioPlaybackUrl(event.musicUrl, request),
    template: { ...event.template, previewImageUrl: templateAssetUrl(event.template.previewImageUrl, request) },
  };
}
