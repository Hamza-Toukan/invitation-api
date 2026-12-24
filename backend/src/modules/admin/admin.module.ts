import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { BillingModule } from '../billing/billing.module';
import { AuthModule } from '../auth/auth.module';
import { AdminService } from './services/admin.service';
import { AdminController } from './controllers/admin.controller';
import { AdminUsersController } from './controllers/admin-users.controller';
import { AdminEventsController } from './controllers/admin-events.controller';
import { AdminTemplatesController } from './controllers/admin-templates.controller';
import { AdminCouponsController } from './controllers/admin-coupons.controller';
import { AdminAudioController } from './controllers/admin-audio.controller';
import { MediaModule } from '../media/media.module';
import { AdminTemplateMediaController, AdminTemplateMediaLinksController } from './controllers/template-media.controller';
import { TemplateMediaService } from './services/template-media.service';

@Module({
  imports: [PrismaModule, BillingModule, AuthModule, MediaModule],
  controllers: [
    AdminController,
    AdminUsersController,
    AdminEventsController,
    AdminTemplatesController,
    AdminCouponsController,
    AdminAudioController,
    AdminTemplateMediaController,
    AdminTemplateMediaLinksController,
  ],
  providers: [AdminService, TemplateMediaService],
  exports: [AdminService],
})
export class AdminModule {}
