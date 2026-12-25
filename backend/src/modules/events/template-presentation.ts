import { TemplateCategory, type Prisma } from '@prisma/client';

export const COVER_LAYOUTS = ['FULL_BLEED', 'EDITORIAL_SPLIT', 'FRAMED', 'ARCH'] as const;
export const COVER_OVERLAYS = ['NONE', 'DARK', 'LIGHT'] as const;
export const IMAGE_FOCUS = ['TOP', 'CENTER', 'BOTTOM'] as const;
export const ORNAMENTS = ['NONE', 'BOTANICAL', 'CLASSIC', 'GEOMETRIC'] as const;

export type TemplatePresentation = {
  coverLayout: typeof COVER_LAYOUTS[number];
  coverOverlay: typeof COVER_OVERLAYS[number];
  imageFocus: typeof IMAGE_FOCUS[number];
  ornament: typeof ORNAMENTS[number];
};

const categoryPresentation: Record<TemplateCategory, TemplatePresentation> = {
  WEDDING: { coverLayout: 'FRAMED', coverOverlay: 'NONE', imageFocus: 'CENTER', ornament: 'CLASSIC' },
  ENGAGEMENT: { coverLayout: 'ARCH', coverOverlay: 'NONE', imageFocus: 'CENTER', ornament: 'BOTANICAL' },
  GRADUATION: { coverLayout: 'EDITORIAL_SPLIT', coverOverlay: 'NONE', imageFocus: 'CENTER', ornament: 'GEOMETRIC' },
};

const templates: Record<string, TemplatePresentation> = {
  'amalfi-rose': { coverLayout: 'ARCH', coverOverlay: 'NONE', imageFocus: 'CENTER', ornament: 'BOTANICAL' },
  'golden-sunset': { coverLayout: 'FULL_BLEED', coverOverlay: 'DARK', imageFocus: 'CENTER', ornament: 'NONE' },
  'soft-blush': { coverLayout: 'FRAMED', coverOverlay: 'NONE', imageFocus: 'CENTER', ornament: 'BOTANICAL' },
  'pink-floral': { coverLayout: 'EDITORIAL_SPLIT', coverOverlay: 'NONE', imageFocus: 'TOP', ornament: 'BOTANICAL' },
  'blue-and-gold': { coverLayout: 'EDITORIAL_SPLIT', coverOverlay: 'NONE', imageFocus: 'CENTER', ornament: 'GEOMETRIC' },
  'midnight-purple': { coverLayout: 'FULL_BLEED', coverOverlay: 'DARK', imageFocus: 'CENTER', ornament: 'GEOMETRIC' },
};

function objectConfig(value: Prisma.JsonValue | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function supported<T extends string>(values: readonly T[], configured: unknown, fallback: T): T {
  return values.find(value => value === configured) ?? fallback;
}

export function defaultTemplatePresentation(slug: string, category: TemplateCategory, config: Prisma.JsonValue): TemplatePresentation {
  const preset = Object.hasOwn(templates, slug) ? templates[slug] : categoryPresentation[category];
  const override = objectConfig(objectConfig(config).presentation);
  const coverLayout = supported(COVER_LAYOUTS, override.coverLayout, preset.coverLayout);
  return {
    coverLayout,
    coverOverlay: coverLayout === 'FULL_BLEED'
      ? supported(COVER_OVERLAYS, override.coverOverlay, preset.coverOverlay === 'NONE' ? 'DARK' : preset.coverOverlay)
      : 'NONE',
    imageFocus: supported(IMAGE_FOCUS, override.imageFocus, preset.imageFocus),
    ornament: supported(ORNAMENTS, override.ornament, preset.ornament),
  };
}
