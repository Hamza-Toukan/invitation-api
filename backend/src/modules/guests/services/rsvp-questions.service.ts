import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RsvpQuestionType, UserRole } from '@prisma/client';
import { ExcelService } from '../../../core/excel/excel.service';
import { PdfService, type RsvpQuestionSummaryReport } from '../../../core/pdf/pdf.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateRsvpQuestionDto } from '../dto/rsvp-question.dto';
import { GuestsService } from './guests.service';
import { requirePlanCapability } from '../../billing/plan-policy';
import { getCoordinatorAccess } from './event-coordinator-access';

const managedQuestionFields = {
  id: true, label: true, type: true, required: true, options: true, archivedAt: true,
} as const;

function getOptionCounts(
  question: { type: RsvpQuestionType; options: string[] },
  counts?: ReadonlyMap<string, number>,
) {
  if (question.type === RsvpQuestionType.TEXT) return [];
  const options = question.type === RsvpQuestionType.YES_NO ? ['yes', 'no'] : question.options;
  return options.map((value) => ({ value, count: counts?.get(value) ?? 0 }));
}

@Injectable()
export class RsvpQuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guests: GuestsService,
    private readonly excel: ExcelService,
    private readonly pdf: PdfService,
  ) {}

  async create(eventId: string, userId: string, role: UserRole, dto: CreateRsvpQuestionDto) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    const label = dto.label.trim();
    if (!label) throw new BadRequestException('Question label cannot be blank');

    const options = (dto.options ?? []).map((option) => option.trim());
    if (dto.type === RsvpQuestionType.SINGLE_CHOICE) {
      if (options.length < 2 || options.some((option) => !option) || new Set(options).size !== options.length) {
        throw new BadRequestException('Supply at least two distinct, nonblank options');
      }
    } else if (options.length) {
      throw new BadRequestException('Only single-choice questions accept options');
    }
    return this.prisma.rsvpQuestion.create({
      data: { eventId, label, type: dto.type, required: dto.required ?? false, options },
      select: managedQuestionFields,
    });
  }

  async list(eventId: string, userId: string, role: UserRole) {
    await getCoordinatorAccess(this.prisma, eventId, userId, role, 'RSVP_READ');
    return this.prisma.rsvpQuestion.findMany({
      where: { eventId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: managedQuestionFields,
    });
  }

  async archive(eventId: string, questionId: string, userId: string, role: UserRole) {
    await this.guests.verifyEventOwnership(eventId, userId, role);
    const result = await this.prisma.rsvpQuestion.updateMany({
      where: { id: questionId, eventId, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (!result.count) {
      const existing = await this.prisma.rsvpQuestion.findFirst({
        where: { id: questionId, eventId }, select: { id: true },
      });
      if (!existing) throw new NotFoundException('RSVP question not found for this event');
    }
  }

  async listAnswers(eventId: string, userId: string, role: UserRole, page: number, limit: number) {
    await getCoordinatorAccess(this.prisma, eventId, userId, role, 'RSVP_READ');
    const results = await this.prisma.guest.findMany({
      where: { event_id: eventId, rsvpAnswers: { some: { question: { eventId } } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit + 1,
      select: {
        id: true, guest_name: true, status: true,
        rsvpAnswers: {
          where: { question: { eventId } },
          orderBy: [{ question: { createdAt: 'asc' } }, { questionId: 'asc' }],
          select: { questionId: true, value: true, question: { select: managedQuestionFields } },
        },
      },
    });
    return {
      guests: results.slice(0, limit).map((guest) => ({
        guestId: guest.id, guestName: guest.guest_name, status: guest.status, answers: guest.rsvpAnswers,
      })),
      page,
      limit,
      hasMore: results.length > limit,
    };
  }

  async getSummary(eventId: string, questionId: string, userId: string, role: UserRole, page: number, limit: number) {
    await getCoordinatorAccess(this.prisma, eventId, userId, role, 'RSVP_READ');

    return this.prisma.$transaction(async (tx) => {
      const question = await tx.rsvpQuestion.findFirst({
        where: { id: questionId, eventId },
        select: managedQuestionFields,
      });
      if (!question) throw new NotFoundException('RSVP question not found for this event');

      const missing = { event_id: eventId, rsvpAnswers: { none: { questionId } } };
      const unansweredCount = await tx.guest.count({ where: missing });
      const answeredCount = await tx.rsvpAnswer.count({ where: { questionId, guest: { event_id: eventId } } });
      const guests = await tx.guest.findMany({
        where: missing,
        orderBy: [{ guest_name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, guest_name: true, status: true },
      });

      const counts = new Map<string, number>();
      if (question.type !== RsvpQuestionType.TEXT) {
        const rows = await tx.rsvpAnswer.groupBy({
          by: ['value'],
          where: { questionId, guest: { event_id: eventId } },
          _count: { _all: true },
        });
        for (const row of rows) counts.set(row.value, row._count._all);
      }

      return {
        question,
        totalGuests: answeredCount + unansweredCount,
        answeredCount,
        unansweredCount,
        optionCounts: getOptionCounts(question, counts),
        unansweredGuests: guests.map(({ id, guest_name, status }) => ({ guestId: id, guestName: guest_name, status })),
        page,
        limit,
        hasMore: page * limit < unansweredCount,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  private async getExportSummary(eventId: string, userId: string, role: UserRole): Promise<RsvpQuestionSummaryReport> {
    const event = await this.guests.verifyEventOwnership(eventId, userId, role);
    await requirePlanCapability(this.prisma, event, 'REPORT_EXPORTS');
    const [questions, guests, optionRows] = await this.prisma.$transaction([
      this.prisma.rsvpQuestion.findMany({
        where: { eventId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: managedQuestionFields,
      }),
      this.prisma.guest.findMany({
        where: { event_id: eventId },
        orderBy: [{ guest_name: 'asc' }, { id: 'asc' }],
        select: {
          id: true, guest_name: true, status: true,
          rsvpAnswers: { where: { question: { eventId } }, select: { questionId: true } },
        },
      }),
      this.prisma.rsvpAnswer.groupBy({
        by: ['questionId', 'value'],
        where: { guest: { event_id: eventId }, question: { eventId, type: { not: RsvpQuestionType.TEXT } } },
        _count: { _all: true },
      }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const answeredByQuestion = new Map(questions.map((question) => [question.id, new Set<string>()]));
    for (const guest of guests) {
      for (const answer of guest.rsvpAnswers) answeredByQuestion.get(answer.questionId)?.add(guest.id);
    }
    const optionCounts = new Map<string, Map<string, number>>();
    for (const row of optionRows) {
      let counts = optionCounts.get(row.questionId);
      if (!counts) {
        counts = new Map();
        optionCounts.set(row.questionId, counts);
      }
      counts.set(row.value, row._count._all);
    }

    const summaries = questions.map((question) => {
      const answeredIds = answeredByQuestion.get(question.id)!;
      const answered = answeredIds.size;
      return {
        questionId: question.id,
        label: question.label,
        questionStatus: question.archivedAt ? 'ARCHIVED' : 'ACTIVE',
        type: question.type,
        totalGuests: guests.length,
        answered,
        unanswered: guests.length - answered,
        optionCounts: getOptionCounts(question, optionCounts.get(question.id)),
        unansweredGuests: (function* () {
          if (answered === guests.length) return;
          for (const guest of guests) {
            if (answeredIds.has(guest.id)) continue;
            yield { guestId: guest.id, guestName: guest.guest_name, status: guest.status };
          }
        })(),
      };
    });
    return { eventTitle: event.event_title, questions: summaries };
  }

  async exportSummaryToPdf(eventId: string, userId: string, role: UserRole) {
    return this.pdf.generateRsvpQuestionsSummaryPdf(await this.getExportSummary(eventId, userId, role));
  }

  async exportSummaryToExcel(eventId: string, userId: string, role: UserRole) {
    const { questions: summaries } = await this.getExportSummary(eventId, userId, role);
    const questionColumns = [
      { key: 'questionId', header: 'Question ID (معرّف السؤال)', width: 38 },
      { key: 'label', header: 'Question (السؤال)', width: 40 },
      { key: 'questionStatus', header: 'Question status (حالة السؤال)', width: 28 },
    ];
    function* unansweredRows() {
      for (const summary of summaries) {
        for (const guest of summary.unansweredGuests) {
          yield { ...summary, ...guest };
        }
      }
    }

    return this.excel.generateWorkbookBuffer([
      {
        name: 'RSVP Summary',
        columns: [
          ...questionColumns,
          { key: 'type', header: 'Question type (نوع السؤال)', width: 25 },
          { key: 'totalGuests', header: 'Guests (إجمالي الضيوف)', width: 24 },
          { key: 'answered', header: 'Answered (أجابوا)', width: 20 },
          { key: 'unanswered', header: 'Unanswered (لم يجيبوا)', width: 24 },
        ],
        rows: summaries,
      },
      {
        name: 'Option Counts',
        columns: [
          ...questionColumns,
          { key: 'value', header: 'Option (الخيار)', width: 30 },
          { key: 'count', header: 'Guest count (عدد الضيوف)', width: 25 },
        ],
        rows: summaries.flatMap((summary) => summary.optionCounts.map((option) => ({ ...summary, ...option }))),
      },
      {
        name: 'Unanswered Guests',
        columns: [
          ...questionColumns,
          { key: 'guestId', header: 'Guest ID (معرّف الضيف)', width: 38 },
          { key: 'guestName', header: 'Guest name (اسم الضيف)', width: 28 },
          { key: 'status', header: 'RSVP status (حالة الرد)', width: 24 },
        ],
        rows: unansweredRows(),
      },
    ]);
  }
}
