import { NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { GuestStatus } from '@prisma/client';
import { Workbook } from 'exceljs';
import { GuestsService } from './guests.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { ExcelService } from '../../../core/excel/excel.service';
import { PdfService } from '../../../core/pdf/pdf.service';

describe('GuestsService', () => {
  let service: GuestsService;
  let mockPrisma: {
    event: { findUnique: jest.Mock; findUniqueOrThrow: jest.Mock };
    order: { findFirst: jest.Mock };
    eventCoordinator: { findUnique: jest.Mock };
    $queryRaw: jest.Mock;
    rsvpQuestion: { findMany: jest.Mock };
    eventTable: { create: jest.Mock; findMany: jest.Mock; findFirst: jest.Mock };
    eventReceptionMember: { findUnique: jest.Mock };
    receptionCheckIn: { create: jest.Mock };
    guestImportPreview: { create: jest.Mock; deleteMany: jest.Mock; findFirst: jest.Mock; updateMany: jest.Mock };
    guest: {
      create: jest.Mock;
      createMany: jest.Mock;
      createManyAndReturn: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let mockExcelService: {
    generateExcelBuffer: jest.Mock;
  };
  let mockPdfService: {
    generateGuestPassPdf: jest.Mock;
  };

  const eventId = '11111111-1111-1111-1111-111111111111';
  const hostId = '22222222-2222-2222-2222-222222222222';
  const otherUserId = '33333333-3333-3333-3333-333333333333';

  beforeEach(() => {
    mockPrisma = {
      event: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(() => mockPrisma.event.findUnique()) },
      order: { findFirst: jest.fn().mockResolvedValue({ plan_max_guests: null }) },
      eventCoordinator: { findUnique: jest.fn().mockResolvedValue(null) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: eventId }]),
      rsvpQuestion: { findMany: jest.fn() },
      eventTable: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
      eventReceptionMember: { findUnique: jest.fn() },
      receptionCheckIn: { create: jest.fn() },
      guestImportPreview: {
        create: jest.fn(), deleteMany: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn(),
      },
      guest: {
        create: jest.fn(),
        createMany: jest.fn(),
        createManyAndReturn: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn(),
        delete: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn((callback) => callback(mockPrisma)),
    };

    mockExcelService = {
      generateExcelBuffer: jest.fn(),
    };

    mockPdfService = {
      generateGuestPassPdf: jest.fn(),
    };

    service = new GuestsService(
      mockPrisma as unknown as PrismaService,
      mockExcelService as unknown as ExcelService,
      mockPdfService as unknown as PdfService,
    );
  });

  it('rejects single and batch guest writes above the paid invitation limit', async () => {
    mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
    mockPrisma.order.findFirst.mockResolvedValue({ plan_max_guests: 2, plan_capabilities: [] });
    mockPrisma.guest.count.mockResolvedValue(2);

    await expect(service.createGuest(eventId, hostId, { guestName: 'Guest' })).rejects.toThrow('allows 2 guest invitations');
    await expect(service.createGuestsBatch(eventId, hostId, { guests: [{ guestName: 'Guest' }] })).rejects.toThrow('allows 2 guest invitations');
    expect(mockPrisma.guest.create).not.toHaveBeenCalled();
    expect(mockPrisma.guest.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('previews an Arabic phone-only worksheet and saves valid rows only after confirmation', async () => {
    mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
    mockPrisma.order.findFirst.mockResolvedValue({ plan_max_guests: 2, plan_capabilities: [] });
    mockPrisma.guest.count.mockResolvedValue(1);
    mockPrisma.guest.findMany.mockResolvedValue([{ phone_number: '0789999999' }]);
    mockPrisma.guest.createMany.mockResolvedValue({ count: 1 });
    const previewId = '44444444-4444-4444-4444-444444444444';
    mockPrisma.guestImportPreview.create.mockImplementation(({ data }) => {
      mockPrisma.guestImportPreview.findFirst.mockResolvedValue({ ...data, id: previewId, importedCount: null });
      return { id: previewId, expiresAt: data.expiresAt };
    });
    mockPrisma.guestImportPreview.updateMany.mockResolvedValue({ count: 1 });
    const importer = new GuestsService(mockPrisma as unknown as PrismaService, new ExcelService(), mockPdfService as unknown as PdfService);
    const book = new Workbook();
    book.addWorksheet('Guests').addRows([
      ['رقم الهاتف'], [791234567], [], ['٠٧٩١٢٣٤٥٦٧'], ['+962789999999'], ['abc'],
    ]);
    const result = await importer.previewGuestImport(eventId, hostId, Buffer.from(await book.xlsx.writeBuffer()));

    expect(result).toMatchObject({
      previewId, canConfirm: true, validRows: 1, duplicatePhoneRows: 2, invalidRows: 1,
      quota: { remainingSlots: 1, invitationsToAdd: 1, exceedsBy: 0 },
      rows: [
        { rowNumber: 2, status: 'VALID' },
        { rowNumber: 4, status: 'DUPLICATE', issue: 'PHONE_REPEATED_IN_FILE', duplicateOfRow: 2 },
        { rowNumber: 5, status: 'DUPLICATE', issue: 'PHONE_ALREADY_IN_EVENT' },
        { rowNumber: 6, status: 'ERROR', issue: 'INVALID_PHONE' },
      ],
    });
    expect(mockPrisma.guest.createMany).not.toHaveBeenCalled();
    await expect(importer.confirmGuestImport(eventId, hostId, previewId)).resolves.toEqual({ previewId, totalImported: 1 });
    expect(mockPrisma.guest.createMany).toHaveBeenCalledWith({ data: [
      expect.objectContaining({ guest_name: 'ضيف', phone_number: '+962791234567', invitation_token: expect.any(String) }),
    ] });
  });

  it('rejects confirmation if an eligible phone was added after the preview', async () => {
    mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
    mockPrisma.guestImportPreview.findFirst.mockResolvedValue({
      id: 'preview', expiresAt: new Date(Date.now() + 60_000), importedCount: null,
      rows: [{ guest_name: 'Guest', phone_number: '+962791234567', companions_allowed: 0, notes: null }],
    });
    mockPrisma.guest.findMany.mockResolvedValue([{ phone_number: '0791234567' }]);
    await expect(service.confirmGuestImport(eventId, hostId, 'preview')).rejects.toMatchObject({
      response: expect.objectContaining({ error: 'IMPORT_PREVIEW_STALE' }),
    });
    expect(mockPrisma.guest.createMany).not.toHaveBeenCalled();
  });

  describe('verifyEventOwnership', () => {
    it('should throw NotFoundException if event does not exist', async () => {
      mockPrisma.event.findUnique.mockResolvedValue(null);
      await expect(service.verifyEventOwnership(eventId, hostId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException if user is not host or admin', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      await expect(service.verifyEventOwnership(eventId, otherUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should succeed if user is host', async () => {
      const mockEvent = { id: eventId, host_id: hostId };
      mockPrisma.event.findUnique.mockResolvedValue(mockEvent);
      const res = await service.verifyEventOwnership(eventId, hostId);
      expect(res).toBe(mockEvent);
    });
  });

  describe('updating guest details', () => {
    const guestId = '44444444-4444-4444-4444-444444444444';
    const tableId = '55555555-5555-5555-5555-555555555555';

    beforeEach(() => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.guest.findFirst.mockResolvedValue({
        id: guestId, event_id: eventId, status: GuestStatus.ACCEPTED,
        table_id: tableId, companions_allowed: 3, companions_confirmed: 2,
      });
    });

    it('rejects lowering the allowed count alone and accepts an explicit correction to both counts', async () => {
      await expect(service.updateGuest(eventId, guestId, hostId, { companionsAllowed: 1 }))
        .rejects.toThrow('Confirmed companions cannot exceed allowed companions');
      expect(mockPrisma.guest.update).not.toHaveBeenCalled();

      await service.updateGuest(eventId, guestId, hostId, {
        guestName: '  أحمد  ', phoneNumber: '0791234567', notes: null,
        companionsAllowed: 1, companionsConfirmed: 1,
      });
      expect(mockPrisma.guest.update).toHaveBeenCalledWith({
        where: { id: guestId, event_id: eventId },
        data: { guest_name: 'أحمد', phone_number: '+962791234567', notes: null, companions_allowed: 1, companions_confirmed: 1 },
      });
    });

    it('rejects increasing confirmed companions beyond the assigned table capacity', async () => {
      mockPrisma.eventTable.findFirst.mockResolvedValue({ id: tableId, capacity: 4 });
      mockPrisma.guest.findMany.mockResolvedValue([{ companions_confirmed: 0 }]);
      await expect(service.updateGuest(eventId, guestId, hostId, { companionsConfirmed: 3 }))
        .rejects.toThrow('Table capacity exceeded');
      expect(mockPrisma.guest.update).not.toHaveBeenCalled();
    });
  });

  it('exports custom answers by question ID as literal Excel cells, including archived questions', async () => {
    mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId, event_title: "Wedding: A/B'" });
    mockPrisma.rsvpQuestion.findMany.mockResolvedValue([
      { id: 'first-question', label: 'الوجبة', archivedAt: null },
      { id: 'older-question', label: 'الوجبة', archivedAt: new Date() },
    ]);
    const guest = {
      phone_number: '0791234567', status: GuestStatus.ACCEPTED,
      companions_allowed: 0, companions_confirmed: 0, checked_in: false, notes: null,
      invitation_token: 'test-token',
    };
    mockPrisma.guest.findMany.mockResolvedValue([
      {
        ...guest, guest_name: 'أحمد',
        rsvpAnswers: [{ questionId: 'older-question', value: 'دجاج' }, { questionId: 'first-question', value: '=1+2' }],
      },
      { ...guest, guest_name: 'سارة', rsvpAnswers: [] },
    ]);
    mockPrisma.$transaction.mockImplementationOnce((queries: Promise<unknown>[]) => Promise.all(queries));
    const exporter = new GuestsService(mockPrisma as unknown as PrismaService, new ExcelService(), mockPdfService as unknown as PdfService);
    const buffer = await exporter.exportGuestsToExcel(eventId, hostId);
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.worksheets[0];

    expect(sheet.getCell('A2').value).toBe('أحمد');
    expect(sheet.getCell('B2').value).toBe('0791234567');
    expect(sheet.getCell('I1').value).toBe('RSVP 1: الوجبة');
    expect(sheet.getCell('J1').value).toBe('RSVP 2 (Archived / مؤرشف): الوجبة');
    expect(sheet.getCell('I2').value).toBe('=1+2');
    expect(sheet.getCell('J2').value).toBe('دجاج');
    expect(sheet.getCell('I3').value).toBeNull();
    expect(sheet.getCell('J3').value).toBeNull();
  });

  describe('getAttendanceSummary', () => {
    it('counts RSVP and arrivals for the event owner', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.guest.count
        .mockResolvedValueOnce(10)
        .mockResolvedValueOnce(6)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(3);

      await expect(service.getAttendanceSummary(eventId, hostId)).resolves.toEqual({
        total: 10, accepted: 6, declined: 2, pending: 2, checkedIn: 3, notArrived: 3,
      });
      expect(mockPrisma.guest.count).toHaveBeenCalledWith({ where: { event_id: eventId, checked_in: true } });
    });

    it('does not expose attendance to another host', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      await expect(service.getAttendanceSummary(eventId, otherUserId)).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.guest.count).not.toHaveBeenCalled();
    });
  });

  describe('event tables', () => {
    it('reports occupied and available seats including companions', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.eventTable.findMany.mockResolvedValue([{
        id: 'table-1', event_id: eventId, name: 'A-1', capacity: 8,
        guests: [{ companions_confirmed: 2 }, { companions_confirmed: 1 }],
      }]);
      await expect(service.getTables(eventId, hostId)).resolves.toEqual([{
        id: 'table-1', event_id: eventId, name: 'A-1', capacity: 8,
        occupiedSeats: 5, availableSeats: 3,
      }]);
    });

    it('rejects table access by a different host', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      await expect(service.getTables(eventId, otherUserId)).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.eventTable.findMany).not.toHaveBeenCalled();
    });
  });

  describe('reminder preview', () => {
    it('returns pending guests with phones for a published event', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId, status: 'PUBLISHED', expires_at: null });
      const guests = [{ id: 'guest-1', guest_name: 'Sara', phone_number: '+962791234567' }];
      mockPrisma.guest.findMany.mockResolvedValue(guests);
      await expect(service.previewPendingReminders(eventId, hostId)).resolves.toEqual(guests);
      expect(mockPrisma.guest.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { event_id: eventId, status: GuestStatus.PENDING, phone_number: { not: null } },
      }));
    });

    it('rejects a draft event', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId, status: 'DRAFT' });
      await expect(service.previewPendingReminders(eventId, hostId)).rejects.toThrow(BadRequestException);
      expect(mockPrisma.guest.findMany).not.toHaveBeenCalled();
    });
  });

  describe('createGuest', () => {
    it('should create guest with auto-generated token and qr hash', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.guest.create.mockImplementation(({ data }: { data: unknown }) =>
        Promise.resolve({ id: 'guest-1', ...(data as object) }),
      );

      const result = await service.createGuest(eventId, hostId, {
        guestName: 'Omar Salem',
        phoneNumber: '0791234567',
        companionsAllowed: 2,
        notes: 'VIP Table 1',
      });

      expect(result).toHaveProperty('id', 'guest-1');
      expect(result).toHaveProperty('invitation_token');
      expect(result).toHaveProperty('qr_code_hash');
      expect(mockPrisma.guest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          event_id: eventId,
          guest_name: 'Omar Salem',
          phone_number: '0791234567',
          companions_allowed: 2,
        }),
      });
    });
  });

  describe('checkInGuest', () => {
    it('rejects an unassigned account before looking up the QR', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.eventReceptionMember.findUnique.mockResolvedValue(null);
      await expect(service.checkInGuest(eventId, 'qr_valid', otherUserId)).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.guest.findFirst).not.toHaveBeenCalled();
    });

    it('lets a member read tables but prevents them from changing seating', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.eventReceptionMember.findUnique.mockResolvedValue({ userId: otherUserId });
      mockPrisma.eventTable.findMany.mockResolvedValue([]);
      await expect(service.getTables(eventId, otherUserId)).resolves.toEqual([]);
      await expect(service.assignGuestTable(eventId, 'guest-1', null, otherUserId)).rejects.toThrow(ForbiddenException);
      await expect(service.listCheckInLog(eventId, otherUserId, 1, 50)).rejects.toThrow(ForbiddenException);
    });
    it('should throw NotFoundException if QR code hash does not match', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.guest.findFirst.mockResolvedValue(null);

      await expect(service.checkInGuest(eventId, 'invalid_qr', hostId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if guest declined', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.guest.findFirst.mockResolvedValue({
        id: 'guest-1',
        event_id: eventId,
        status: GuestStatus.DECLINED,
      });

      await expect(service.checkInGuest(eventId, 'qr_declined', hostId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should return alreadyCheckedIn: true if already checked in', async () => {
      const checkedInAt = new Date();
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.guest.findFirst.mockResolvedValue({
        id: 'guest-1',
        event_id: eventId,
        guest_name: 'Omar',
        status: GuestStatus.ACCEPTED,
        checked_in: true,
        checked_in_at: checkedInAt,
        companions_confirmed: 1,
      });

      const res = await service.checkInGuest(eventId, 'qr_valid', hostId);
      expect(res.alreadyCheckedIn).toBe(true);
      expect(res.guest.name).toBe('Omar');
    });

    it('records only the operator who wins the first scan', async () => {
      mockPrisma.event.findUnique.mockResolvedValue({ id: eventId, host_id: hostId });
      mockPrisma.eventReceptionMember.findUnique.mockResolvedValue({ userId: otherUserId });
      mockPrisma.guest.findFirst.mockResolvedValue({
        id: 'guest-1',
        event_id: eventId,
        guest_name: 'Omar',
        status: GuestStatus.PENDING,
        checked_in: false,
        companions_confirmed: 2,
      });
      const checkedInAt = new Date();
      mockPrisma.guest.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });
      mockPrisma.guest.findUnique.mockResolvedValue({
        id: 'guest-1',
        guest_name: 'Omar',
        checked_in: true,
        checked_in_at: checkedInAt,
        companions_confirmed: 2,
      });

      const first = await service.checkInGuest(eventId, 'qr_valid', otherUserId, undefined, 'Sara');
      const repeat = await service.checkInGuest(eventId, 'qr_valid', hostId);
      expect(first.alreadyCheckedIn).toBe(false);
      expect(repeat).toMatchObject({ alreadyCheckedIn: true, checkedInAt: first.checkedInAt });
      expect(mockPrisma.receptionCheckIn.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.receptionCheckIn.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorId: otherUserId, actorName: 'Sara', guestId: 'guest-1', eventId,
          checkedInAt: mockPrisma.guest.updateMany.mock.calls[0][0].data.checked_in_at,
        }),
      });
    });
  });
});
