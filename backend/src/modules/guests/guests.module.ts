import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ExcelModule } from '../../core/excel/excel.module';
import { PdfModule } from '../../core/pdf/pdf.module';
import { AppCacheModule } from '../../core/cache/cache.module';
import { GuestsService } from './services/guests.service';
import { RsvpService } from './services/rsvp.service';
import { GuestAdminController } from './controllers/guest-admin.controller';
import { GuestCheckinController } from './controllers/guest-checkin.controller';
import { InvitationPublicController } from './controllers/invitation-public.controller';
import { EventTablesController } from './controllers/event-tables.controller';
import { RemindersController, RsvpDeadlineController } from './controllers/reminders.controller';
import { RsvpRemindersService } from './services/rsvp-reminders.service';
import { NotificationModule } from '../../core/notifications/notification.module';
import { ReceptionTeamController } from './controllers/reception-team.controller';
import { RsvpQuestionsController } from './controllers/rsvp-questions.controller';
import { RsvpQuestionsService } from './services/rsvp-questions.service';
import { InvitationDispatchController, InvitationDeliveryCallbackController } from './controllers/invitation-dispatch.controller';
import { InvitationDispatchService } from './services/invitation-dispatch.service';
import { EventUpdateController } from './controllers/event-update.controller';
import { EventUpdateService } from './services/event-update.service';
import { EventCancellationController } from './controllers/event-cancellation.controller';
import { EventCancellationService } from './services/event-cancellation.service';
import { EventCoordinatorsController } from './controllers/event-coordinators.controller';
import { EventCoordinatorsService } from './services/event-coordinators.service';
import { GuestFollowUpService } from './services/guest-follow-up.service';

@Module({
  imports: [PrismaModule, ExcelModule, PdfModule, AppCacheModule, NotificationModule],
  controllers: [
    GuestAdminController,
    GuestCheckinController,
    InvitationPublicController,
    EventTablesController,
    RemindersController,
    RsvpDeadlineController,
    ReceptionTeamController,
    RsvpQuestionsController,
    InvitationDispatchController,
    InvitationDeliveryCallbackController,
    EventUpdateController,
    EventCancellationController,
    EventCoordinatorsController,
  ],
  providers: [GuestsService, RsvpService, RsvpRemindersService, RsvpQuestionsService, InvitationDispatchService, EventUpdateService, EventCancellationService, EventCoordinatorsService, GuestFollowUpService],
  exports: [GuestsService, RsvpService],
})
export class GuestsModule {}
