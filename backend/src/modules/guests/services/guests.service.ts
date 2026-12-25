import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  GoneException,
  Logger,
} from '@nestjs/common';
import { GuestStatus, UserRole, Prisma, EventStatus, type Event } from '@prisma/client';
import * as QRCode from 'qrcode';
import { PrismaService } from '../../../prisma/prisma.service';
import { normalizePhoneNumber } from '../../auth/utils/phone.util';
import { ExcelService } from '../../../core/excel/excel.service';
import { PdfService } from '../../../core/pdf/pdf.service';
import { assertGuestCapacity, lockPlanEvent, readEventPlan, requirePlanCapability } from '../../billing/plan-policy';
import { getCoordinatorAccess, guestForCoordinator, hasCoordinatorPermission, requireCoordinatorAccess } from './event-coordinator-access';
import { CreateGuestDto, BatchCreateGuestsDto, QueryGuestsDto, CreateEventTableDto, UpdateGuestDto } from '../dto';

interface RawGuestExcelRow {
  name?: unknown;
  phone?: unknown;
  companions?: unknown;
  notes?: unknown;
}

type ImportGuest = {
  guest_name: string;
  phone_number: string | null;
  companions_allowed: number;
  notes: string | null;
};

const IMPORT_PREVIEW_TTL = 30 * 60_000;

@Injectable()
export class GuestsService {
  private readonly logger = new Logger(GuestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly excelService: ExcelService,
    private readonly pdfService: PdfService,
  ) {}

  /**
   * Helper to verify that the requesting user owns the event (or is an ADMIN).
   */
  async verifyEventOwnership(eventId: string, userId: string, userRole: UserRole = UserRole.HOST, db: Prisma.TransactionClient = this.prisma) {
    const event = await db.event.findUnique({
      where: { id: eventId },
    });

    if (!event) {
      throw new NotFoundException(`Event with ID "${eventId}" not found`);
    }

    if (userRole !== UserRole.ADMIN && userRole !== UserRole.SUPER_ADMIN && event.host_id !== userId) {
      throw new ForbiddenException('You do not have permission to manage guests for this event');
    }

    return event;
  }

  /**
   * Generates a cryptographically random URL-safe invitation token and unique QR hash.
   */
  private generateGuestTokens() {
    const randomHex = crypto.randomUUID().replace(/-/g, '');
    const invitation_token = `inv_${randomHex.slice(0, 16)}`;
    const qr_code_hash = `qr_${randomHex.slice(16, 32)}`;
    return { invitation_token, qr_code_hash };
  }

  private async withGuestSlots<T>(eventId: string, write: (
    tx: Prisma.TransactionClient, plan: Awaited<ReturnType<typeof readEventPlan>>, event: Event,
  ) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      await lockPlanEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      const plan = await readEventPlan(tx, event);
      return write(tx, plan, event);
    });
  }

  /**
   * Creates a single guest with unique invitation token and QR hash.
   */
  async createGuest(eventId: string, userId: string, dto: CreateGuestDto, userRole?: UserRole) {
    await getCoordinatorAccess(this.prisma, eventId, userId, userRole, 'GUESTS_WRITE');
    const { invitation_token, qr_code_hash } = this.generateGuestTokens();

    return this.withGuestSlots(eventId, async (tx, plan, event) => {
      const permissions = await requireCoordinatorAccess(tx, event, userId, userRole, 'GUESTS_WRITE');
      if (plan.maxGuests !== null) await assertGuestCapacity(tx, eventId, plan.maxGuests, 1);
      const guest = await tx.guest.create({
        data: {
          event_id: eventId,
          guest_name: dto.guestName.trim(),
          phone_number: dto.phoneNumber?.trim() ?? null,
          companions_allowed: dto.companionsAllowed ?? 0,
          notes: dto.notes?.trim() ?? null,
          invitation_token,
          qr_code_hash,
        },
      });
      return guestForCoordinator(guest, permissions);
    });
  }

  /**
   * Batch creates multiple guests in a single transaction.
   */
  async createGuestsBatch(
    eventId: string,
    userId: string,
    dto: BatchCreateGuestsDto,
    userRole?: UserRole,
  ) {
    await getCoordinatorAccess(this.prisma, eventId, userId, userRole, 'GUESTS_WRITE');

    const guestData = dto.guests.map((g) => {
      const { invitation_token, qr_code_hash } = this.generateGuestTokens();
      return {
        event_id: eventId,
        guest_name: g.guestName.trim(),
        phone_number: g.phoneNumber?.trim() ?? null,
        companions_allowed: g.companionsAllowed ?? 0,
        notes: g.notes?.trim() ?? null,
        invitation_token,
        qr_code_hash,
      };
    });

    return this.withGuestSlots(eventId, async (tx, plan, event) => {
      const permissions = await requireCoordinatorAccess(tx, event, userId, userRole, 'GUESTS_WRITE');
      if (plan.maxGuests !== null) await assertGuestCapacity(tx, eventId, plan.maxGuests, guestData.length);
      const guests = await tx.guest.createManyAndReturn({ data: guestData });
      const byToken = new Map(guests.map(guest => [guest.invitation_token, guest]));
      return guestData.map(guest => guestForCoordinator(byToken.get(guest.invitation_token)!, permissions));
    });
  }

  /**
   * Classifies the uploaded rows and stores just the eligible rows for confirmation.
   */
  async previewGuestImport(
    eventId: string,
    userId: string,
    fileBuffer: Buffer,
  ) {
    await this.verifyEventOwnership(eventId, userId);

    const columnMapping: Record<string, keyof RawGuestExcelRow> = {
      name: 'name',
      'guest name': 'name',
      'الاسم': 'name',
      'اسم الضيف': 'name',
      phone: 'phone',
      'phone number': 'phone',
      'الهاتف': 'phone',
      'رقم الهاتف': 'phone',
      'رقم الموبايل': 'phone',
      'رقم الجوال': 'phone',
      'رقم': 'phone',
      companions: 'companions',
      'companions allowed': 'companions',
      'المرافقين': 'companions',
      'عدد المرافقين': 'companions',
      notes: 'notes',
      'ملاحظات': 'notes',
      'الطاولة': 'notes',
    };

    const parsedRows = await this.excelService.parseExcelRows<RawGuestExcelRow>(fileBuffer, columnMapping);
    if (parsedRows.length === 0) {
      throw new BadRequestException('Excel file does not contain any guest data rows');
    }
    const now = new Date();
    await this.prisma.guestImportPreview.deleteMany({ where: { expiresAt: { lte: now } } });

    return this.prisma.$transaction(async tx => {
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) throw new NotFoundException('Event not found');
      if (event.host_id !== userId) throw new ForbiddenException('You do not own this event');
      const plan = await readEventPlan(tx, event);
      const existing = await tx.guest.findMany({ where: { event_id: eventId }, select: { phone_number: true } });
      const existingPhones = new Set(existing.map(guest => this.normalizeExcelPhone(guest.phone_number)));
      const accepted: ImportGuest[] = [];
      const filePhones = new Map<string, number>();

      const rows = parsedRows.map(({ rowNumber, values }) => {
        const name = String(values.name ?? '').trim();
        const rawPhone = String(values.phone ?? '').trim();
        const phone = this.normalizeExcelPhone(values.phone);
        const notes = String(values.notes ?? '').trim() || null;
        const rawCompanions = String(values.companions ?? '').trim();
        const companions = rawCompanions === '' ? 0 : /^\d+$/.test(rawCompanions) ? Number(rawCompanions) : NaN;
        const row = {
          rowNumber, guestName: name || (phone ? 'ضيف' : null), phoneNumber: phone ?? (rawPhone || null),
          companionsAllowed: Number.isInteger(companions) && companions <= 20 ? companions : null, notes,
        };
        if (rawPhone && !phone) return { ...row, status: 'ERROR', issue: 'INVALID_PHONE', duplicateOfRow: null };
        if (!name && !phone) return { ...row, status: 'ERROR', issue: 'MISSING_NAME_OR_PHONE', duplicateOfRow: null };
        if (row.companionsAllowed === null) {
          return { ...row, status: 'ERROR', issue: 'INVALID_COMPANIONS', duplicateOfRow: null };
        }
        if (phone && existingPhones.has(phone)) {
          return { ...row, status: 'DUPLICATE', issue: 'PHONE_ALREADY_IN_EVENT', duplicateOfRow: null };
        }
        const duplicateOfRow = phone ? filePhones.get(phone) : undefined;
        if (duplicateOfRow !== undefined) {
          return { ...row, status: 'DUPLICATE', issue: 'PHONE_REPEATED_IN_FILE', duplicateOfRow };
        }
        if (phone) filePhones.set(phone, rowNumber);
        accepted.push({
          guest_name: name || 'ضيف',
          phone_number: phone,
          companions_allowed: row.companionsAllowed,
          notes,
        });
        return { ...row, status: 'VALID', issue: null, duplicateOfRow: null };
      });

      const invitationsToAdd = accepted.length;
      const remainingSlots = plan.maxGuests === null ? null : Math.max(0, plan.maxGuests - existing.length);
      const exceedsBy = remainingSlots === null ? 0 : Math.max(0, invitationsToAdd - remainingSlots);
      const canConfirm = invitationsToAdd > 0 && exceedsBy === 0;
      const preview = canConfirm ? await tx.guestImportPreview.create({
        data: { eventId, hostId: userId, rows: accepted, expiresAt: new Date(Date.now() + IMPORT_PREVIEW_TTL) },
        select: { id: true, expiresAt: true },
      }) : null;
      return {
        previewId: preview?.id ?? null, expiresAt: preview?.expiresAt ?? null, canConfirm, rows,
        validRows: invitationsToAdd,
        duplicatePhoneRows: rows.filter(row => row.status === 'DUPLICATE').length,
        invalidRows: rows.filter(row => row.status === 'ERROR').length,
        quota: { existingGuests: existing.length, maxGuests: plan.maxGuests, remainingSlots, invitationsToAdd, exceedsBy },
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async confirmGuestImport(eventId: string, userId: string, previewId: string) {
    await this.verifyEventOwnership(eventId, userId);
    return this.withGuestSlots(eventId, async (tx, plan) => {
      const preview = await tx.guestImportPreview.findFirst({ where: { id: previewId, eventId, hostId: userId } });
      if (!preview) throw new NotFoundException('Guest import preview not found');
      if (preview.expiresAt <= new Date()) throw new GoneException('Guest import preview expired. Upload the workbook again.');
      if (preview.importedCount !== null) return { previewId: preview.id, totalImported: preview.importedCount };

      const rows = preview.rows as ImportGuest[];
      const phones = new Set(rows.map(row => row.phone_number).filter(phone => phone !== null));
      if (phones.size) {
        const existing = await tx.guest.findMany({
          where: { event_id: eventId, phone_number: { not: null } }, select: { phone_number: true },
        });
        if (existing.some(guest => {
          const phone = this.normalizeExcelPhone(guest.phone_number);
          return phone !== null && phones.has(phone);
        })) {
          throw new ConflictException({ message: 'Guest phone numbers changed after the preview. Upload the workbook again.', error: 'IMPORT_PREVIEW_STALE' });
        }
      }
      if (plan.maxGuests !== null) await assertGuestCapacity(tx, eventId, plan.maxGuests, rows.length);
      const { count } = await tx.guest.createMany({
        data: rows.map(row => ({ ...row, event_id: eventId, ...this.generateGuestTokens() })),
      });
      const updated = await tx.guestImportPreview.updateMany({
        where: { id: preview.id, expiresAt: { gt: new Date() } },
        data: { importedCount: count, rows: Prisma.DbNull },
      });
      if (!updated.count) throw new GoneException('Guest import preview expired. Upload the workbook again.');
      return { previewId: preview.id, totalImported: count };
    });
  }

  private normalizeExcelPhone(value: unknown) {
    if (typeof value !== 'string' && !(typeof value === 'number' && Number.isSafeInteger(value))) return null;
    const digits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
    const phone = normalizePhoneNumber(String(value).replace(/[٠-٩۰-۹]/g, digit => String(digits.indexOf(digit) % 10)));
    return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
  }

  /**
   * Exports the event guest list and custom RSVP answers from the same database snapshot.
   */
  async exportGuestsToExcel(eventId: string, userId: string, userRole?: UserRole): Promise<Buffer> {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);
    await requirePlanCapability(this.prisma, event, 'REPORT_EXPORTS');
    const [guests, questions] = await this.prisma.$transaction([
      this.prisma.guest.findMany({
        where: { event_id: eventId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          guest_name: true,
          phone_number: true,
          status: true,
          companions_allowed: true,
          companions_confirmed: true,
          checked_in: true,
          notes: true,
          invitation_token: true,
          rsvpAnswers: {
            where: { question: { eventId } },
            select: { questionId: true, value: true },
          },
        },
      }),
      this.prisma.rsvpQuestion.findMany({
        where: { eventId, OR: [{ archivedAt: null }, { answers: { some: { guest: { event_id: eventId } } } }] },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, label: true, archivedAt: true },
      }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const columns = [
      { header: 'Guest Name (اسم الضيف)', key: 'guest_name', width: 25 },
      { header: 'Phone Number (الهاتف)', key: 'phone_number', width: 18 },
      { header: 'RSVP Status (الحالة)', key: 'status', width: 15 },
      { header: 'Companions Allowed (المرافقين المسموحين)', key: 'companions_allowed', width: 18 },
      { header: 'Companions Confirmed (المؤكدين)', key: 'companions_confirmed', width: 18 },
      { header: 'Checked In (حضر؟)', key: 'checked_in', width: 14 },
      { header: 'Notes (ملاحظات/طاولة)', key: 'notes', width: 22 },
      { header: 'Invitation Token (رمز الدعوة)', key: 'invitation_token', width: 25 },
      ...questions.map((question, index) => ({
        header: `RSVP ${index + 1}${question.archivedAt ? ' (Archived / مؤرشف)' : ''}: ${question.label}`,
        key: `answer_${question.id}`,
        width: 36,
      })),
    ];

    const data = guests.map((g) => ({
      guest_name: g.guest_name,
      phone_number: g.phone_number || '-',
      status: g.status,
      companions_allowed: g.companions_allowed,
      companions_confirmed: g.companions_confirmed,
      checked_in: g.checked_in ? 'Yes (نعم)' : 'No (لا)',
      notes: g.notes || '-',
      invitation_token: g.invitation_token,
      ...Object.fromEntries(g.rsvpAnswers.map(({ questionId, value }) => [`answer_${questionId}`, value])),
    }));

    const sheetTitle = event.event_title.replace(/[\\/?*:[\]]/g, ' ').trim()
      .slice(0, 20).replace(/[\uD800-\uDBFF]$/, '').trimEnd().replace(/'$/, '').trimEnd();
    return this.excelService.generateExcelBuffer(
      columns,
      data,
      sheetTitle ? `Guests - ${sheetTitle}` : 'Guests',
    );
  }

  /**
   * Returns a paginated list of guests with filters.
   */
  async getGuests(
    eventId: string,
    userId: string,
    query: QueryGuestsDto,
    userRole?: UserRole,
  ) {
    const { permissions } = await getCoordinatorAccess(this.prisma, eventId, userId, userRole, 'GUESTS_READ', 'RSVP_READ');

    const whereClause: Record<string, unknown> = { event_id: eventId };

    if (query.status) {
      whereClause.status = query.status;
    }

    if (query.checkedIn !== undefined) {
      whereClause.checked_in = query.checkedIn;
    }

    if (query.search && query.search.trim().length > 0) {
      whereClause.OR = [
        { guest_name: { contains: query.search.trim(), mode: 'insensitive' } },
        ...(hasCoordinatorPermission(permissions, 'GUESTS_READ') ? [{ phone_number: { contains: query.search.trim() } }] : []),
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [total, guests] = await Promise.all([
      this.prisma.guest.count({ where: whereClause }),
      this.prisma.guest.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      data: guests.map(guest => guestForCoordinator(guest, permissions)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getAttendanceSummary(eventId: string, userId: string, userRole?: UserRole) {
    await getCoordinatorAccess(this.prisma, eventId, userId, userRole, 'GUESTS_READ', 'RSVP_READ');
    const base = { event_id: eventId };
    const [total, accepted, declined, pending, checkedIn] = await Promise.all([
      this.prisma.guest.count({ where: base }),
      this.prisma.guest.count({ where: { ...base, status: GuestStatus.ACCEPTED } }),
      this.prisma.guest.count({ where: { ...base, status: GuestStatus.DECLINED } }),
      this.prisma.guest.count({ where: { ...base, status: GuestStatus.PENDING } }),
      this.prisma.guest.count({ where: { ...base, checked_in: true } }),
    ]);
    return { total, accepted, declined, pending, checkedIn, notArrived: Math.max(0, accepted - checkedIn) };
  }

  async previewPendingReminders(eventId: string, userId: string, userRole?: UserRole) {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);
    const now = new Date();
    if (event.status !== EventStatus.PUBLISHED || event.event_date <= now ||
        (event.expires_at && event.expires_at <= now) ||
        (event.rsvp_reply_deadline && event.rsvp_reply_deadline <= now)) {
      throw new BadRequestException('Event is not open for reminders');
    }
    await requirePlanCapability(this.prisma, event, 'MESSAGING');
    return this.prisma.guest.findMany({
      where: { event_id: eventId, status: GuestStatus.PENDING, phone_number: { not: null } },
      select: { id: true, guest_name: true, phone_number: true },
      orderBy: { guest_name: 'asc' },
    });
  }

  async createTable(eventId: string, userId: string, dto: CreateEventTableDto, userRole?: UserRole) {
    await this.verifyEventOwnership(eventId, userId, userRole);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockPlanEvent(tx, eventId);
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
        await requirePlanCapability(tx, event, 'TABLE_SEATING', true);
        return tx.eventTable.create({ data: { event_id: eventId, name: dto.name.trim(), capacity: dto.capacity } });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('Table name already exists for this event');
      }
      throw error;
    }
  }

  async deleteTable(eventId: string, tableId: string, userId: string, userRole?: UserRole) {
    await this.verifyEventOwnership(eventId, userId, userRole);
    const deleted = await this.prisma.eventTable.deleteMany({ where: { id: tableId, event_id: eventId } });
    if (!deleted.count) throw new NotFoundException('Table not found for this event');
  }

  async getTables(eventId: string, userId: string, userRole?: UserRole) {
    const event = await this.verifyReceptionAccess(eventId, userId, userRole);
    await requirePlanCapability(this.prisma, event, 'TABLE_SEATING', true);
    const tables = await this.prisma.eventTable.findMany({
      where: { event_id: eventId }, include: { guests: { select: { companions_confirmed: true } } },
      orderBy: { name: 'asc' },
    });
    return tables.map(({ guests, ...table }) => {
      const occupiedSeats = guests.reduce((sum, guest) => sum + 1 + guest.companions_confirmed, 0);
      return { ...table, occupiedSeats, availableSeats: table.capacity - occupiedSeats };
    });
  }

  async verifyReceptionAccess(eventId: string, userId: string, userRole?: UserRole) {
    try {
      return await this.verifyEventOwnership(eventId, userId, userRole);
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      const member = await this.prisma.eventReceptionMember.findUnique({
        where: { eventId_userId: { eventId, userId } },
        select: { userId: true },
      });
      if (!member) throw new ForbiddenException('Reception access is required for this event');
      return this.prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    }
  }

  async addReceptionMember(eventId: string, userId: string, phoneNumber: string, userRole?: UserRole) {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);
    await requirePlanCapability(this.prisma, event, 'RECEPTION');
    const phone = normalizePhoneNumber(phoneNumber);
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new BadRequestException('Invalid phone number');
    const account = await this.prisma.user.findUnique({
      where: { phone_number: phone },
      select: { id: true },
    });
    if (!account) throw new NotFoundException('Reception member must sign in before being added');
    await this.prisma.eventReceptionMember.createMany({
      data: [{ eventId, userId: account.id }],
      skipDuplicates: true,
    });
    return this.prisma.eventReceptionMember.findUniqueOrThrow({
      where: { eventId_userId: { eventId, userId: account.id } },
      select: { userId: true, addedAt: true, user: { select: { name: true, phone_number: true } } },
    });
  }

  async listReceptionTeam(eventId: string, userId: string, userRole?: UserRole) {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);
    await requirePlanCapability(this.prisma, event, 'RECEPTION');
    return this.prisma.eventReceptionMember.findMany({
      where: { eventId },
      orderBy: [{ addedAt: 'asc' }, { userId: 'asc' }],
      select: { userId: true, addedAt: true, user: { select: { name: true, phone_number: true } } },
    });
  }

  async listReceptionEvents(userId: string) {
    const members = await this.prisma.eventReceptionMember.findMany({
      where: { userId },
      orderBy: [{ event: { event_date: 'asc' } }, { eventId: 'asc' }],
      select: { event: { select: { id: true, event_title: true, event_date: true } } },
    });
    return members.map(({ event }) => event);
  }

  async removeReceptionMember(eventId: string, userId: string, memberId: string, userRole?: UserRole) {
    await this.verifyEventOwnership(eventId, userId, userRole);
    await this.prisma.eventReceptionMember.deleteMany({ where: { eventId, userId: memberId } });
  }

  async listCheckInLog(eventId: string, userId: string, page: number, limit: number, userRole?: UserRole) {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);
    await requirePlanCapability(this.prisma, event, 'RECEPTION');
    return this.prisma.receptionCheckIn.findMany({
      where: { eventId },
      orderBy: [{ checkedInAt: 'desc' }, { guestId: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async assignGuestTable(eventId: string, guestId: string, tableId: string | null, userId: string, userRole?: UserRole) {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);
    if (tableId) await requirePlanCapability(this.prisma, event, 'TABLE_SEATING', true);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const guest = await tx.guest.findFirst({ where: { id: guestId, event_id: eventId } });
        if (!guest) throw new NotFoundException('Guest not found for this event');
        if (tableId) await this.assertTableCapacity(tx, eventId, tableId, guestId, guest.companions_confirmed);
        return tx.guest.update({ where: { id: guestId }, data: { table_id: tableId } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new BadRequestException('Table assignment conflicted; please retry');
      }
      throw error;
    }
  }

  private async assertTableCapacity(db: Prisma.TransactionClient, eventId: string, tableId: string, guestId: string, confirmed: number) {
    const table = await db.eventTable.findFirst({ where: { id: tableId, event_id: eventId } });
    if (!table) throw new NotFoundException('Table not found for this event');
    const assigned = await db.guest.findMany({
      where: { table_id: tableId, id: { not: guestId } },
      select: { companions_confirmed: true },
    });
    const occupiedSeats = assigned.reduce((sum, item) => sum + 1 + item.companions_confirmed, 0);
    if (occupiedSeats + 1 + confirmed > table.capacity) {
      throw new BadRequestException('Table capacity exceeded');
    }
  }

  async updateGuest(eventId: string, guestId: string, userId: string, dto: UpdateGuestDto, userRole?: UserRole) {
    await getCoordinatorAccess(this.prisma, eventId, userId, userRole, 'GUESTS_WRITE');
    const updates: Prisma.GuestUpdateInput = {};
    if (dto.guestName !== undefined) {
      const name = dto.guestName.trim();
      if (!name) throw new BadRequestException('Guest name cannot be blank');
      updates.guest_name = name;
    }
    if (dto.phoneNumber !== undefined) {
      updates.phone_number = null;
      if (dto.phoneNumber !== null) {
        const phone = dto.phoneNumber.trim().replace(/[\s()-]/g, '');
        const jordanian = /^(?:\+?962|0)?7[789]\d{7}$/.test(phone);
        const international = /^(?:\+|00)[1-9]\d{7,14}$/.test(phone);
        if (!jordanian && !international) throw new BadRequestException('Invalid phone number. Use a Jordanian mobile number or include the international country code.');
        updates.phone_number = normalizePhoneNumber(phone);
      }
    }
    if (dto.notes !== undefined) updates.notes = dto.notes?.trim() || null;
    if (dto.companionsAllowed !== undefined) updates.companions_allowed = dto.companionsAllowed;
    if (dto.companionsConfirmed !== undefined) updates.companions_confirmed = dto.companionsConfirmed;
    if (!Object.keys(updates).length) throw new BadRequestException('Provide at least one guest field to update');

    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockPlanEvent(tx, eventId);
        const { permissions } = await getCoordinatorAccess(tx, eventId, userId, userRole, 'GUESTS_WRITE');
        if ((dto.notes !== undefined || dto.companionsConfirmed !== undefined) && !hasCoordinatorPermission(permissions, 'RSVP_WRITE')) {
          throw new ForbiddenException({ message: 'RSVP_WRITE is required to edit confirmed companions or stored notes', error: 'COORDINATOR_PERMISSION_REQUIRED' });
        }
        const guest = await tx.guest.findFirst({ where: { id: guestId, event_id: eventId } });
        if (!guest) throw new NotFoundException('Guest not found for this event');
        if (dto.companionsAllowed !== undefined || dto.companionsConfirmed !== undefined) {
          const allowed = dto.companionsAllowed ?? guest.companions_allowed;
          const confirmed = dto.companionsConfirmed ?? guest.companions_confirmed;
          if (confirmed > allowed) throw new BadRequestException('Confirmed companions cannot exceed allowed companions');
          if (dto.companionsConfirmed !== undefined && confirmed > 0 && guest.status !== GuestStatus.ACCEPTED) {
            throw new BadRequestException('Only a guest who accepted can have confirmed companions');
          }
          if (guest.table_id && confirmed > guest.companions_confirmed) {
            await this.assertTableCapacity(tx, eventId, guest.table_id, guestId, confirmed);
          }
        }
        const updated = await tx.guest.update({ where: { id: guestId, event_id: eventId }, data: updates });
        return guestForCoordinator(updated, permissions);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034') throw new ConflictException('Guest changed while saving. Please try again.');
        if (error.code === 'P2025') throw new NotFoundException('Guest not found for this event');
      }
      throw error;
    }
  }

  /**
   * Deletes a guest record.
   */
  async deleteGuest(eventId: string, guestId: string, userId: string, userRole?: UserRole) {
    await getCoordinatorAccess(this.prisma, eventId, userId, userRole, 'GUESTS_DELETE');
    await this.prisma.$transaction(async tx => {
      await lockPlanEvent(tx, eventId);
      const { permissions } = await getCoordinatorAccess(tx, eventId, userId, userRole, 'GUESTS_DELETE');
      const removed = await tx.guest.deleteMany({ where: { id: guestId, event_id: eventId } });
      if (!removed.count) throw new NotFoundException(`Guest with ID "${guestId}" not found for this event`);
      if (permissions !== null) {
        await tx.auditLog.create({
          data: { actor_id: userId, action: 'COORDINATOR_GUEST_REMOVED', entity_type: 'EVENT', entity_id: eventId, old_values: { guestId } },
        });
      }
    });

    return { message: 'Guest removed successfully' };
  }

  /**
   * Generates a personalized VIP Guest Pass PDF with embedded QR Code.
   */
  async generateGuestPassPdf(
    eventId: string,
    guestId: string,
    userId: string,
    userRole?: UserRole,
  ): Promise<Buffer> {
    const event = await this.verifyEventOwnership(eventId, userId, userRole);

    const guest = await this.prisma.guest.findFirst({
      where: { id: guestId, event_id: eventId },
      include: { table: { select: { name: true } } },
    });

    if (!guest) {
      throw new NotFoundException(`Guest with ID "${guestId}" not found`);
    }

    // Generate QR Code image buffer from the guest's qr_code_hash
    const qrData = guest.qr_code_hash || guest.invitation_token;
    const qrBuffer = await QRCode.toBuffer(qrData, {
      width: 300,
      margin: 1,
      color: { dark: '#111827', light: '#FFFFFF' },
    });

    return this.pdfService.generateGuestPassPdf({
      name: guest.guest_name,
      eventTitle: event.event_title,
      qrCodeBuffer: qrBuffer,
      tableNumber: guest.table?.name || undefined,
    });
  }

  /**
   * Reception QR Check-in: validates QR hash, ensures guest accepted, and updates check-in status.
   */
  async checkInGuest(eventId: string, qrCodeHash: string, userId: string, userRole?: UserRole, actorName: string | null = null) {
    const event = await this.verifyReceptionAccess(eventId, userId, userRole);
    await requirePlanCapability(this.prisma, event, 'RECEPTION');
    const { guest, alreadyCheckedIn } = await this.prisma.$transaction(async (tx) => {
      await lockPlanEvent(tx, eventId);
      const currentEvent = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      if (currentEvent.status === EventStatus.CANCELLED) throw new ConflictException('This event was cancelled');
      const include = { table: { select: { name: true } } } as const;
      const guest = await tx.guest.findFirst({
        where: { event_id: eventId, OR: [{ qr_code_hash: qrCodeHash }, { invitation_token: qrCodeHash }] },
        include,
      });
      if (!guest) throw new NotFoundException('Invalid QR code: Guest not found for this event');
      if (guest.checked_in) return { guest, alreadyCheckedIn: true };
      if (guest.status === GuestStatus.DECLINED) throw new BadRequestException('Guest has previously declined this invitation');
      const checkedInAt = new Date();
      const updated = await tx.guest.updateMany({
        where: { id: guest.id, checked_in: false, status: { not: GuestStatus.DECLINED } },
        data: { checked_in: true, checked_in_at: checkedInAt, status: GuestStatus.ACCEPTED },
      });
      const current = await tx.guest.findUnique({ where: { id: guest.id }, include });
      if (!current) throw new NotFoundException('Guest no longer exists');
      if (!updated.count) {
        if (!current.checked_in) throw new BadRequestException('Guest has previously declined this invitation');
        return { guest: current, alreadyCheckedIn: true };
      }
      await tx.receptionCheckIn.create({
        data: { eventId, guestId: guest.id, guestName: current.guest_name, actorId: userId, actorName, checkedInAt },
      });
      return { guest: current, alreadyCheckedIn: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    return {
      alreadyCheckedIn,
      checkedInAt: guest.checked_in_at,
      guest: {
        id: guest.id,
        name: guest.guest_name,
        companionsConfirmed: guest.companions_confirmed,
        table: guest.table?.name ?? null,
      },
      message: alreadyCheckedIn ? 'Guest was already checked in earlier' : 'Guest successfully checked in at reception desk',
    };
  }
}
