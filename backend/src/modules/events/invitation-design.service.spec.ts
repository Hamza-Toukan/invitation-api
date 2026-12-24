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
    ['modern-floral-engagement', 'CAIRO', 'ENGAGEMENT_ANNOUNCEMENT', 'announcementText'],
    ['golden-excellence-graduation', 'TAJAWAL', 'GRADUATION_ACHIEVEMENT', 'achievementText'],
  ])('keeps the %s defaults, options and stored design aligned', async (slug, font, section, field) => {
    const template = { id: eventId, slug, default_config: {} };
    prisma.template.findFirst.mockResolvedValue(template);
    prisma.event.findUnique.mockResolvedValue({
      id: eventId, host_id: hostId, status: EventStatus.DRAFT, event_title: 'Test', template, gallery: [],
    });
    const options = await service.options(slug);
    expect(options.defaults).toMatchObject({ templateSlug: slug, font, [field]: expect.any(String) });
    expect(options.defaults.sections).toContain(section);
    expect(options.textLimits).toHaveProperty(field, 400);
    const saved = await service.save(eventId, hostId, UserRole.HOST, { expectedRevision: 0, [field]: 'Custom text' });
    expect(saved.draft).toMatchObject({ font, [field]: 'Custom text' });
    expect(prisma.invitationDesign.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ draftConfig: saved.draft }),
    }));
  });

  it.each([
    { font: 'TAJAWAL' },
    { sections: ['COVER', 'GRADUATION_ACHIEVEMENT'] },
    { achievementText: 'A graduation detail' },
  ] as const)('rejects options outside the engagement template: %j', async options => {
    prisma.event.findUnique.mockResolvedValue({
      id: eventId, host_id: hostId, status: EventStatus.DRAFT, event_title: 'Test',
      template: { slug: 'modern-floral-engagement', default_config: {} },
    });
    await expect(service.save(eventId, hostId, UserRole.HOST, {
      expectedRevision: 0, ...options, ...('sections' in options && { sections: [...options.sections] }),
    })).rejects.toMatchObject({ response: expect.objectContaining({ error: 'DESIGN_OPTION_UNSUPPORTED' }) });
    expect(prisma.invitationDesign.upsert).not.toHaveBeenCalled();
  });
});
