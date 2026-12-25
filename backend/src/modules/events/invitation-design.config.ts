import { TemplateCategory, type Prisma } from '@prisma/client';
import { templateMediaUrls, type TemplateMedia } from './template-catalog';
import { defaultTemplatePresentation, type TemplatePresentation } from './template-presentation';

export const DESIGN_FONTS = ['AMIRI', 'CAIRO', 'TAJAWAL'] as const;
const COMMON_SECTIONS = ['COVER', 'WELCOME', 'EVENT_DETAILS', 'COUNTDOWN', 'RSVP', 'GALLERY'] as const;
export const DESIGN_SECTIONS = [...COMMON_SECTIONS, 'ENGAGEMENT_ANNOUNCEMENT', 'GRADUATION_ACHIEVEMENT'] as const;
export const DESIGN_COLORS = ['primaryColor', 'backgroundColor', 'textColor'] as const;
export const HEX_COLOR = /^#[a-f\d]{6}$/i;
export const DESIGN_TEXT_LIMITS = { heading: 120, welcomeMessage: 600, closingText: 200 };
export const FEATURE_TEXT_LIMIT = 400;

export type DesignFont = typeof DESIGN_FONTS[number];
export type DesignSection = typeof DESIGN_SECTIONS[number];

export type InvitationDesignSnapshot = {
  schemaVersion: 1;
  templateSlug: string;
  templateCategory?: TemplateCategory;
  templatePreviewImageUrl?: string | null;
  templateCoverImageUrl?: string | null;
  templateMusicUrl?: string | null;
  templateConfig: Prisma.JsonValue;
  presentation?: TemplatePresentation;
  heading: string;
  welcomeMessage: string;
  closingText: string;
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  font: DesignFont;
  sections: DesignSection[];
  announcementText?: string;
  achievementText?: string;
};

type DesignProfile = {
  heading: string;
  welcomeMessage: string;
  closingText: string;
  palette: Record<typeof DESIGN_COLORS[number], string>;
  fonts: readonly DesignFont[];
  sections: readonly DesignSection[];
  defaultSections: readonly DesignSection[];
  featureText?: { field: 'announcementText' | 'achievementText'; value: string };
};

const PROFILES: Record<TemplateCategory, DesignProfile> = {
  WEDDING: {
    heading: 'دعوة زفاف',
    welcomeMessage: 'نتشرّف بدعوتكم لمشاركتنا فرحتنا.',
    closingText: '',
    palette: { primaryColor: '#D4AF37', backgroundColor: '#FFF9ED', textColor: '#292524' },
    fonts: DESIGN_FONTS,
    sections: COMMON_SECTIONS,
    defaultSections: ['COVER', 'WELCOME', 'EVENT_DETAILS', 'COUNTDOWN', 'RSVP'],
  },
  ENGAGEMENT: {
    heading: 'دعوة خطوبة',
    welcomeMessage: 'يسعدنا حضوركم ومشاركتنا فرحة الخطوبة.',
    closingText: 'نفرح بوجودكم معنا.',
    palette: { primaryColor: '#E0A96D', backgroundColor: '#FFF4EF', textColor: '#4A5568' },
    fonts: ['CAIRO', 'AMIRI'],
    sections: [...COMMON_SECTIONS, 'ENGAGEMENT_ANNOUNCEMENT'],
    defaultSections: ['COVER', 'WELCOME', 'ENGAGEMENT_ANNOUNCEMENT', 'EVENT_DETAILS', 'RSVP'],
    featureText: { field: 'announcementText', value: 'بكل محبة نعلن خطوبتنا.' },
  },
  GRADUATION: {
    heading: 'دعوة تخرّج',
    welcomeMessage: 'شاركونا الاحتفال بالتخرّج وبداية مرحلة جديدة.',
    closingText: 'بحضوركم تكتمل الفرحة.',
    palette: { primaryColor: '#2563EB', backgroundColor: '#F0F6FF', textColor: '#172554' },
    fonts: ['TAJAWAL', 'CAIRO'],
    sections: [...COMMON_SECTIONS, 'GRADUATION_ACHIEVEMENT'],
    defaultSections: ['COVER', 'GRADUATION_ACHIEVEMENT', 'WELCOME', 'EVENT_DETAILS', 'COUNTDOWN', 'RSVP'],
    featureText: { field: 'achievementText', value: 'نحتفل اليوم بثمرة سنوات من الجدّ والاجتهاد.' },
  },
};

export function designProfile(category: TemplateCategory) {
  return PROFILES[category];
}

export function storedInvitationDesign(value: Prisma.JsonValue | undefined): InvitationDesignSnapshot | null {
  return (value as InvitationDesignSnapshot | null | undefined) ?? null;
}

type DesignTemplate = TemplateMedia & {
  slug: string;
  category: TemplateCategory;
  default_config: Prisma.JsonValue;
  preview_image_url: string | null;
};

export function editableDraftDesign(event: {
  template: DesignTemplate;
  event_title: string;
  invitationDesign: { draftConfig: Prisma.JsonValue } | null;
  gallery: readonly unknown[];
}) {
  return storedInvitationDesign(event.invitationDesign?.draftConfig)
    ?? designDefaults(event.template, event.event_title, event.gallery.length > 0);
}

export function designDefaults(template: DesignTemplate, eventTitle?: string, showGallery = false): InvitationDesignSnapshot {
  const profile = designProfile(template.category);
  const templateConfig = template.default_config;
  const config = templateConfig && typeof templateConfig === 'object' && !Array.isArray(templateConfig) ? templateConfig : {};
  const paletteColor = (name: string, fallback: string) => {
    const value = config[name];
    return typeof value === 'string' && HEX_COLOR.test(value) ? value : fallback;
  };
  const defaultText = (name: 'welcomeMessage' | 'closingText') => {
    const value = config[name];
    return typeof value === 'string' && value.trim().length <= DESIGN_TEXT_LIMITS[name]
      ? value.trim()
      : profile[name];
  };
  const font = profile.fonts.find(candidate => candidate === config.font) ?? profile.fonts[0];
  const media = templateMediaUrls(template);
  return {
    schemaVersion: 1, templateSlug: template.slug, templateConfig,
    presentation: defaultTemplatePresentation(template.slug, template.category, templateConfig),
    templateCategory: template.category, templatePreviewImageUrl: media.previewImageUrl,
    templateCoverImageUrl: media.defaultCoverUrl, templateMusicUrl: media.defaultMusicUrl,
    heading: eventTitle?.trim().slice(0, DESIGN_TEXT_LIMITS.heading) || profile.heading,
    welcomeMessage: defaultText('welcomeMessage'),
    closingText: defaultText('closingText'),
    primaryColor: paletteColor('primaryColor', profile.palette.primaryColor),
    backgroundColor: paletteColor('backgroundColor', profile.palette.backgroundColor),
    textColor: paletteColor('textColor', profile.palette.textColor),
    font,
    sections: showGallery ? [...profile.defaultSections, 'GALLERY'] : [...profile.defaultSections],
    ...(profile.featureText && { [profile.featureText.field]: profile.featureText.value }),
  };
}
