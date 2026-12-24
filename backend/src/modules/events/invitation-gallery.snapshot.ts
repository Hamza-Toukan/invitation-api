import type { Prisma } from '@prisma/client';

export type GalleryImage = { id: string; imageUrl: string; order: number };

export const galleryRows = {
  orderBy: [{ display_order: 'asc' }, { id: 'asc' }],
  select: { id: true, image_url: true, display_order: true },
} satisfies Prisma.EventGalleryFindManyArgs;

export function galleryImages(rows: Array<{ id: string; image_url: string; display_order: number }>): GalleryImage[] {
  return rows.map(({ id, image_url, display_order }) => ({ id, imageUrl: image_url, order: display_order }));
}

export async function readDraftGallery(tx: Prisma.TransactionClient, eventId: string) {
  return galleryImages(await tx.eventGallery.findMany({ where: { event_id: eventId }, ...galleryRows }));
}

export function publishedGallery(snapshot: Prisma.JsonValue | undefined): GalleryImage[] {
  return Array.isArray(snapshot) ? snapshot as GalleryImage[] : [];
}
