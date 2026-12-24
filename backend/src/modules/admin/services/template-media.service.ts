import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TemplateMediaKind } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { MediaService } from '../../media/media.service';
import { ListTemplateMediaDto, UpdateTemplateMediaDto, UploadTemplateMediaDto } from '../dto/template-media.dto';

const assetFields = {
  id: true, kind: true, label: true, mimeType: true, sizeBytes: true, url: true, createdAt: true,
} satisfies Prisma.TemplateMediaAssetSelect;

const linkFields = {
  id: true, previewAsset: { select: assetFields }, coverAsset: { select: assetFields },
  musicAsset: { select: assetFields },
} satisfies Prisma.TemplateSelect;

const slots = [
  { input: 'previewAssetId', column: 'preview_asset_id', kind: TemplateMediaKind.TEMPLATE_IMAGE },
  { input: 'coverAssetId', column: 'cover_asset_id', kind: TemplateMediaKind.COVER_IMAGE },
  { input: 'musicAssetId', column: 'music_asset_id', kind: TemplateMediaKind.MUSIC },
] as const;

@Injectable()
export class TemplateMediaService {
  constructor(private readonly prisma: PrismaService, private readonly media: MediaService) {}

  async list({ kind, page, limit }: ListTemplateMediaDto) {
    const where = kind ? { kind } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.templateMediaAsset.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit, take: limit, select: assetFields,
      }),
      this.prisma.templateMediaAsset.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items, total, page, limit, hasMore: page * limit < total };
  }

  async upload(dto: UploadTemplateMediaDto, body: Buffer, mimeType?: string) {
    const file = await this.media.uploadTemplateMedia(dto.kind, body, mimeType);
    try {
      return await this.prisma.templateMediaAsset.create({
        data: {
          kind: dto.kind, label: dto.label, mimeType: file.contentType,
          sizeBytes: body.length, url: file.url, storageKey: file.key,
        },
        select: assetFields,
      });
    } catch (error) {
      // A connection failure can leave the database outcome unknown.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2004') {
        await this.media.discardEventMedia(file.key);
      }
      throw error;
    }
  }

  getLinks(templateId: string) {
    return this.readLinks(this.prisma, templateId);
  }

  async updateLinks(templateId: string, dto: UpdateTemplateMediaDto) {
    const updates = slots.filter(slot => dto[slot.input] !== undefined);
    if (!updates.length) throw new BadRequestException('Provide at least one media slot');

    return this.prisma.$transaction(async tx => {
      const ids = updates.flatMap(slot => dto[slot.input] ?? []);
      const assets = ids.length ? await tx.templateMediaAsset.findMany({
        where: { id: { in: ids } }, select: { id: true, kind: true },
      }) : [];
      const data: Pick<Prisma.TemplateUncheckedUpdateManyInput,
        'preview_asset_id' | 'cover_asset_id' | 'music_asset_id'> = {};
      for (const slot of updates) {
        const assetId = dto[slot.input] as string | null;
        if (assetId !== null) {
          const asset = assets.find(item => item.id === assetId.toLowerCase());
          if (!asset) throw new NotFoundException('Media asset not found');
          if (asset.kind !== slot.kind) {
            throw new BadRequestException({ message: `${slot.input} requires a ${slot.kind} asset`, error: 'TEMPLATE_MEDIA_KIND_MISMATCH' });
          }
        }
        data[slot.column] = assetId;
      }
      const { count } = await tx.template.updateMany({ where: { id: templateId }, data });
      if (!count) throw new NotFoundException('Template not found');
      return this.readLinks(tx, templateId);
    });
  }

  private async readLinks(db: Prisma.TransactionClient, templateId: string) {
    const template = await db.template.findUnique({ where: { id: templateId }, select: linkFields });
    if (!template) throw new NotFoundException('Template not found');
    const { id, ...assets } = template;
    return { templateId: id, ...assets };
  }
}
