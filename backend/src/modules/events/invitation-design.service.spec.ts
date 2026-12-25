import { EventStatus, UserRole } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvitationDesignService } from './invitation-design.service';

describe('template design profiles', () => {
  const eventId = '11111111-1111-4111-8111-111111111111';
  const hostId = '22222222-2222-4222-8222-222222222222';
  const prisma = {
    event: { findUnique: jest.fn() },
    template: { findFirst: jest.fn() },
    invitationDesign: { upsert: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const service = new InvitationDesignService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$queryRaw.mockResolvedValue([{ id: eventId }]);
    prisma.$transaction.mockImplementation(callback => callback(prisma));
  });

  it.each([
    ['modern-floral-engagement', 'ENGAGEMENT', 'CAIRO', 'ENGAGEMENT_ANNOUNCEMENT', 'announcementText'],
    ['golden-excellence-graduation', 'GRADUATION', 'TAJAWAL', 'GRADUATION_ACHIEVEMENT', 'achievementText'],
    ['admin-created-engagement', 'ENGAGEMENT', 'CAIRO', 'ENGAGEMENT_ANNOUNCEMENT', 'announcementText'],
  ])('keeps the %s defaults, options and stored design aligned', async (slug, category, font, section, field) => {
    const template = { id: eventId, slug, category, default_config: { primaryColor: '#123456' }, preview_image_url: null };
    prisma.template.findFirst.mockResolvedValue(template);
    prisma.event.findUnique.mockResolvedValue({
      id: eventId, host_id: hostId, status: EventStatus.DRAFT, event_title: 'Test', template, gallery: [],
    });
    const options = await service.options(slug);
    expect(options.defaults).toMatchObject({ templateSlug: slug, templateCategory: category, primaryColor: '#123456', font, [field]: expect.any(String) });
    expect(options.defaults.sections).toContain(section);
    expect(options.textLimits).toHaveProperty(field, 400);
    const saved = await service.save(eventId, hostId, UserRole.HOST, { expectedRevision: 0, [field]: 'Custom text' });
    expect(saved.draft).toMatchObject({ font, [field]: 'Custom text' });
    expect(prisma.invitationDesign.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ draftConfig: saved.draft }),
    }));
  });

  it('uses configured wedding typography and copy while falling back for invalid values', async () => {
    prisma.template.findFirst.mockResolvedValue({
      id: eventId, slug: 'amalfi-rose', category: 'WEDDING', preview_image_url: null,
      default_config: { font: 'TAJAWAL', welcomeMessage: '  أهلاً بكم  ', closingText: 'س'.repeat(201) },
    });
    expect((await service.options('amalfi-rose')).defaults).toMatchObject({
      font: 'TAJAWAL', welcomeMessage: 'أهلاً بكم', closingText: '',
    });

    prisma.template.findFirst.mockResolvedValue({
      id: eventId, slug: 'modern-floral-engagement', category: 'ENGAGEMENT', preview_image_url: null,
      default_config: { font: 'TAJAWAL' },
    });
    expect((await service.options('modern-floral-engagement')).defaults.font).toBe('CAIRO');
  });

  it('uses the template cover preset and validates admin overrides against supported styles', async () => {
    prisma.template.findFirst.mockResolvedValue({
      id: eventId, slug: 'midnight-purple', category: 'WEDDING', preview_image_url: null,
      default_config: { presentation: { coverLayout: 'ARCH', coverOverlay: 'DARK', imageFocus: 'TOP', ornament: 'UNKNOWN' } },
    });
    expect((await service.options('midnight-purple')).defaults.presentation).toEqual({
      coverLayout: 'ARCH', coverOverlay: 'NONE', imageFocus: 'TOP', ornament: 'GEOMETRIC',
    });

    prisma.template.findFirst.mockResolvedValue({
      id: eventId, slug: 'golden-sunset', category: 'WEDDING', preview_image_url: null, default_config: {},
    });
    expect((await service.options('golden-sunset')).defaults.presentation).toEqual({
      coverLayout: 'FULL_BLEED', coverOverlay: 'DARK', imageFocus: 'CENTER', ornament: 'NONE',
    });
  });

  it.each([
    { font: 'TAJAWAL' },
    { sections: ['COVER', 'GRADUATION_ACHIEVEMENT'] },
    { achievementText: 'A graduation detail' },
  ] as const)('rejects options outside the engagement template: %j', async options => {
    prisma.event.findUnique.mockResolvedValue({
      id: eventId, host_id: hostId, status: EventStatus.DRAFT, event_title: 'Test',
      template: { slug: 'modern-floral-engagement', category: 'ENGAGEMENT', default_config: {}, preview_image_url: null },
      gallery: [],
    });
    await expect(service.save(eventId, hostId, UserRole.HOST, {
      expectedRevision: 0, ...options, ...('sections' in options && { sections: [...options.sections] }),
    })).rejects.toMatchObject({ response: expect.objectContaining({ error: 'DESIGN_OPTION_UNSUPPORTED' }) });
    expect(prisma.invitationDesign.upsert).not.toHaveBeenCalled();
  });
});
