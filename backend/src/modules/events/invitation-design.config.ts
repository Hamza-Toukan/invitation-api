import type { Prisma } from '@prisma/client';

export const DESIGN_TEMPLATE_SLUGS = ['classic-royal-wedding', 'modern-floral-engagement', 'golden-excellence-graduation'] as const;
export const DESIGN_FONTS = ['AMIRI', 'CAIRO', 'TAJAWAL'] as const;
const COMMON_SECTIONS = ['COVER', 'WELCOME', 'EVENT_DETAILS', 'COUNTDOWN', 'RSVP', 'GALLERY'] as const;
export const DESIGN_SECTIONS = [...COMMON_SECTIONS, 'ENGAGEMENT_ANNOUNCEMENT', 'GRADUATION_ACHIEVEMENT'] as const;
export const DESIGN_COLORS = ['primaryColor', 'backgroundColor', 'textColor'] as const;
export const HEX_COLOR = /^#[a-f\d]{6}$/i;
export const DESIGN_TEXT_LIMITS = { heading: 120, welcomeMessage: 600, closingText: 200 };
export const FEATURE_TEXT_LIMIT = 400;

type DesignTemplateSlug = typeof DESIGN_TEMPLATE_SLUGS[number];
export type DesignFont = typeof DESIGN_FONTS[number];
export type DesignSection = typeof DESIGN_SECTIONS[number];

export type InvitationDesignSnapshot = {
  schemaVersion: 1;
  templateSlug: DesignTemplateSlug;
  templateConfig: Prisma.JsonValue;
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

const PROFILES: Record<DesignTemplateSlug, DesignProfile> = {
  'classic-royal-wedding': {
    heading: 'دعوة زفاف',
    welcomeMessage: 'نتشرّف بدعوتكم لمشاركتنا فرحتنا.',
    closingText: '',
    palette: { primaryColor: '#D4AF37', backgroundColor: '#FFF9ED', textColor: '#292524' },
    fonts: DESIGN_FONTS,
    sections: COMMON_SECTIONS,
    defaultSections: ['COVER', 'WELCOME', 'EVENT_DETAILS', 'COUNTDOWN', 'RSVP'],
  },
  'modern-floral-engagement': {
    heading: 'دعوة خطوبة',
    welcomeMessage: 'يسعدنا حضوركم ومشاركتنا فرحة الخطوبة.',
    closingText: 'نفرح بوجودكم معنا.',
    palette: { primaryColor: '#E0A96D', backgroundColor: '#FFF4EF', textColor: '#4A5568' },
    fonts: ['CAIRO', 'AMIRI'],
    sections: [...COMMON_SECTIONS, 'ENGAGEMENT_ANNOUNCEMENT'],
    defaultSections: ['COVER', 'WELCOME', 'ENGAGEMENT_ANNOUNCEMENT', 'EVENT_DETAILS', 'RSVP'],
    featureText: { field: 'announcementText', value: 'بكل محبة نعلن خطوبتنا.' },
  },
  'golden-excellence-graduation': {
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

export function isDesignTemplateSlug(slug: string): slug is DesignTemplateSlug {
  return DESIGN_TEMPLATE_SLUGS.some(supported => supported === slug);
}

export function designProfile(slug: DesignTemplateSlug) {
  return PROFILES[slug];
}

export function storedInvitationDesign(value: Prisma.JsonValue | undefined): InvitationDesignSnapshot | null {
  return (value as InvitationDesignSnapshot | null | undefined) ?? null;
}

export function designDefaults(slug: DesignTemplateSlug, templateConfig: Prisma.JsonValue, eventTitle?: string): InvitationDesignSnapshot {
  const profile = designProfile(slug);
  const palette = templateConfig && typeof templateConfig === 'object' && !Array.isArray(templateConfig) ? templateConfig : {};
  const paletteColor = (name: string, fallback: string) => {
    const value = palette[name];
    return typeof value === 'string' && HEX_COLOR.test(value) ? value : fallback;
  };
  return {
    schemaVersion: 1, templateSlug: slug, templateConfig,
    heading: eventTitle?.trim().slice(0, DESIGN_TEXT_LIMITS.heading) || profile.heading,
    welcomeMessage: profile.welcomeMessage,
    closingText: profile.closingText,
    primaryColor: paletteColor('primaryColor', profile.palette.primaryColor),
    backgroundColor: paletteColor('backgroundColor', profile.palette.backgroundColor),
    textColor: paletteColor('textColor', profile.palette.textColor),
    font: profile.fonts[0],
    sections: [...profile.defaultSections],
    ...(profile.featureText && { [profile.featureText.field]: profile.featureText.value }),
  };
}
