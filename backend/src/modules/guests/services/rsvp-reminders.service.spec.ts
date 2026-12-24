import { NotificationChannel, RsvpReminderStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GuestsService } from './guests.service';
import { RsvpRemindersService } from './rsvp-reminders.service';

describe('RSVP reminder worker', () => {
  const previousEnvironment = process.env;
  const reminder = {
    id: 'reminder', eventId: 'event', sendAt: new Date(0),
    status: RsvpReminderStatus.RUNNING, channel: NotificationChannel.SMS, kind: 'RSVP', questionId: null,
  };
  const sendSms = jest.fn();
  const prisma = {
    event: { findUnique: jest.fn() },
    rsvpQuestion: { findFirst: jest.fn() },
    guest: { findMany: jest.fn(), findFirst: jest.fn() },
    rsvpReminder: { findMany: jest.fn(), updateMany: jest.fn() },
    rsvpReminderAttempt: { createMany: jest.fn(), updateMany: jest.fn() },
  };
  const service = new RsvpRemindersService(
    prisma as unknown as PrismaService, {} as GuestsService,
    { sendSms, sendWhatsApp: jest.fn() },
  );

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
      ...previousEnvironment,
      NOTIFICATION_DELIVERY_URL: 'https://gateway.example/send',
      RSVP_INVITATION_BASE_URL: 'https://invites.example',
    };
    prisma.event.findUnique.mockResolvedValue({
      id: reminder.eventId, status: 'PUBLISHED', expires_at: null,
      event_date: new Date(Date.now() + 3_600_000),
    });
    prisma.rsvpReminder.findMany.mockResolvedValue([reminder]);
    prisma.guest.findMany.mockResolvedValue([{ id: 'guest' }]);
    prisma.guest.findFirst.mockResolvedValue({
      phone_number: '0791234567', invitation_token: 'inv_example',
    });
    prisma.rsvpReminderAttempt.createMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => { process.env = previousEnvironment; });

  it('only sends from the worker that wins the unique attempt claim', async () => {
    prisma.rsvpReminderAttempt.createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    sendSms.mockResolvedValue({ success: true, messageId: 'provider-1' });

    await Promise.all([service.processDue(), service.processDue()]);

    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(sendSms).toHaveBeenCalledWith('+962791234567', expect.stringContaining('https://invites.example/invite/inv_example'));
    expect(prisma.rsvpReminderAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'SENT', messageId: 'provider-1' },
    }));
  });

  it('sends the separate reminder to confirmed guests after the reply deadline and claims it once', async () => {
    prisma.event.findUnique.mockResolvedValue({
      id: reminder.eventId, status: 'PUBLISHED', expires_at: null,
      event_date: new Date(Date.now() + 3_600_000), rsvp_reply_deadline: new Date(0),
    });
    prisma.rsvpReminder.findMany.mockResolvedValue([
      reminder, { ...reminder, id: 'pre-event-reminder', kind: 'PRE_EVENT' },
    ]);
    prisma.rsvpReminderAttempt.createMany
      .mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    sendSms.mockResolvedValue({ success: true });

    await Promise.all([service.processDue(), service.processDue()]);

    expect(prisma.rsvpReminder.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: reminder.id }), data: { status: 'SKIPPED' },
    }));
    expect(prisma.guest.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.guest.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: 'ACCEPTED' }),
    }));
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(sendSms).toHaveBeenCalledWith('+962791234567', expect.stringContaining('تذكير بقرب موعد المناسبة'));
  });

  it('skips the guest if they replied after being selected', async () => {
    prisma.guest.findFirst.mockResolvedValue(null);
    await service.processDue();
    expect(sendSms).not.toHaveBeenCalled();
    expect(prisma.rsvpReminderAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'SKIPPED' }),
    }));
  });

  it('claims a question reminder once and filters out guests with an answer or a declined RSVP', async () => {
    const questionId = 'question-1';
    prisma.rsvpQuestion.findFirst.mockResolvedValue({ label: 'اختيار الوجبة' });
    prisma.rsvpReminder.findMany.mockResolvedValue([{ ...reminder, kind: 'QUESTION', questionId }]);
    prisma.rsvpReminderAttempt.createMany
      .mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    sendSms.mockResolvedValue({ success: true });

    await Promise.all([service.processDue(), service.processDue()]);

    const eligibility = { status: { in: ['PENDING', 'ACCEPTED'] }, rsvpAnswers: { none: { questionId } } };
    expect(prisma.guest.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining(eligibility),
    }));
    expect(prisma.guest.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining(eligibility),
    }));
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(sendSms).toHaveBeenCalledWith('+962791234567', expect.stringContaining('اختيار الوجبة'));
  });

  it('skips a question recipient whose answer arrived before dispatch', async () => {
    prisma.rsvpQuestion.findFirst.mockResolvedValue({ label: 'Meal' });
    prisma.rsvpReminder.findMany.mockResolvedValue([{ ...reminder, kind: 'QUESTION', questionId: 'question-1' }]);
    prisma.guest.findFirst.mockResolvedValue(null);

    await service.processDue();

    expect(sendSms).not.toHaveBeenCalled();
    expect(prisma.rsvpReminderAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'SKIPPED' }),
    }));
  });

  it('stops a scheduled question reminder when the question is archived', async () => {
    prisma.rsvpQuestion.findFirst.mockResolvedValue(null);
    prisma.rsvpReminder.findMany.mockResolvedValue([{ ...reminder, kind: 'QUESTION', questionId: 'question-1' }]);

    await service.processDue();

    expect(prisma.rsvpReminder.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'SKIPPED' },
    }));
    expect(prisma.guest.findMany).not.toHaveBeenCalled();
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('records an uncertain outcome without sending again when the claim already exists', async () => {
    sendSms.mockRejectedValue(new Error('connection lost after submission'));
    await service.processDue();
    prisma.rsvpReminderAttempt.createMany.mockResolvedValue({ count: 0 });
    await service.processDue();

    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(prisma.rsvpReminderAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ guestId: 'guest' }),
      data: expect.objectContaining({ status: 'UNKNOWN' }),
    }));
  });
});
