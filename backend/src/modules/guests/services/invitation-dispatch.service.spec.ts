import { PrismaService } from '../../../prisma/prisma.service';
import { GuestsService } from './guests.service';
import { InvitationDispatchService } from './invitation-dispatch.service';
import { UserRole } from '@prisma/client';

describe('Invitation dispatch worker', () => {
  const originalEnv = process.env;
  const dispatches = {
    updateMany: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
  };
  const history = { create: jest.fn(), findUnique: jest.fn() };
  const verifyEventOwnership = jest.fn();
  const prisma = {
    invitationDispatch: dispatches,
    invitationDispatchAttempt: history,
    order: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const sendWhatsApp = jest.fn();
  const service = new InvitationDispatchService(
    prisma as unknown as PrismaService,
    { verifyEventOwnership } as unknown as GuestsService,
    { sendWhatsApp, sendSms: jest.fn() },
  );

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
      ...originalEnv,
      INVITATION_WHATSAPP_ENABLED: 'true',
      INVITATION_WHATSAPP_TEMPLATE: 'wedding_invitation',
      NOTIFICATION_DELIVERY_URL: 'https://gateway.example/send',
      RSVP_INVITATION_BASE_URL: 'https://invites.example',
      INVITATION_WHATSAPP_WEBHOOK_TOKEN: 'local-test-token',
    };
    dispatches.findMany.mockResolvedValue([{ id: 'dispatch-1', attemptId: 'attempt-1' }]);
    dispatches.findFirst.mockResolvedValue({
      guest: {
        guest_name: 'Sara',
        phone_number: '0791234567',
        invitation_token: 'inv_sara',
        event: { event_title: 'Wedding' },
      },
    });
  });

  afterEach(() => { process.env = originalEnv; });

  it('submits only once when two workers see the same queued invitation', async () => {
    let claimed = false;
    dispatches.updateMany.mockImplementation(({ where }) => {
      if (where.status !== 'QUEUED') return { count: 0 };
      if (claimed) return { count: 0 };
      claimed = true;
      return { count: 1 };
    });
    sendWhatsApp.mockResolvedValue({ success: true, messageId: 'provider-1' });

    await Promise.all([service.processQueued(), service.processQueued()]);

    expect(sendWhatsApp).toHaveBeenCalledTimes(1);
    expect(sendWhatsApp).toHaveBeenCalledWith('+962791234567', 'wedding_invitation', {
      guestName: 'Sara',
      eventTitle: 'Wedding',
      invitationUrl: 'https://invites.example/invite/inv_sara',
    }, 'attempt-1');
    expect(dispatches.updateMany).toHaveBeenCalledWith({
      where: { id: 'dispatch-1', attemptId: 'attempt-1', status: 'SENDING' },
      data: { status: 'SENT', messageId: 'provider-1', error: null },
    });
  });

  it('retains the duplicate guard when the gateway outcome is unknown', async () => {
    let status = 'QUEUED';
    dispatches.updateMany.mockImplementation(({ where, data }) => {
      if (!where.id || where.status !== status) return { count: 0 };
      status = data.status;
      return { count: 1 };
    });
    sendWhatsApp.mockRejectedValue(new Error('Connection interrupted'));

    await service.processQueued();
    await service.processQueued();

    expect(sendWhatsApp).toHaveBeenCalledTimes(1);
    expect(dispatches.updateMany).toHaveBeenCalledWith({
      where: { id: 'dispatch-1', attemptId: 'attempt-1', status: 'SENDING' },
      data: { status: 'UNKNOWN', error: 'Sending outcome could not be confirmed' },
    });
  });

  it('archives a confirmed failure once and acknowledges callbacks for the archived attempt', async () => {
    prisma.$transaction.mockImplementation(callback => callback(prisma));
    verifyEventOwnership.mockResolvedValue({ id: 'event-1', status: 'PUBLISHED', event_date: new Date(Date.now() + 60000), legacy_plan_access: true });
    prisma.order.findFirst.mockResolvedValue(null);
    dispatches.findFirst.mockResolvedValue({
      attemptId: 'attempt-1', status: 'FAILED', error: 'Provider reported delivery failure',
      queuedAt: new Date(), updatedAt: new Date(), messageId: 'provider-1',
      guest: { status: 'PENDING', phone_number: '0791234567' },
    });
    dispatches.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
    const retry = () => service.retry('event-1', 'dispatch-1', 'attempt-1', 'host-1', UserRole.HOST);

    const result = await retry();
    expect(result).toMatchObject({ id: 'dispatch-1', status: 'QUEUED' });
    expect(result.attemptId).not.toBe('attempt-1');
    await expect(retry()).rejects.toThrow('Reload and try again');
    expect(history.create).toHaveBeenCalledTimes(1);
    expect(history.create).toHaveBeenCalledWith({ data: expect.objectContaining({ id: 'attempt-1', dispatchId: 'dispatch-1' }) });
    dispatches.findUnique.mockResolvedValue(null);
    history.findUnique.mockResolvedValue({ id: 'attempt-1' });
    await expect(service.applyDeliveryStatus('Bearer local-test-token', 'attempt-1', 'DELIVERED')).resolves.toBeUndefined();
    expect(dispatches.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ attemptId: 'attempt-1' }),
    }));
  });
});
