import { Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { TemplatesController } from './templates.controller';
import { AudioLibraryController } from './audio-library.controller';
import { EventsService } from './events.service';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { InvitationPreviewManagementController, PublicInvitationPreviewController } from './invitation-previews.controller';
import { InvitationPreviewsService } from './invitation-previews.service';
import { InvitationDesignController, TemplateDesignOptionsController } from './invitation-design.controller';
import { InvitationDesignService } from './invitation-design.service';
import { MediaModule } from '../media/media.module';
import { InvitationCoverController } from './invitation-cover.controller';
import { InvitationCoverService } from './invitation-cover.service';
import { InvitationMusicController } from './invitation-music.controller';
import { InvitationMusicService } from './invitation-music.service';
import { InvitationGalleryController } from './invitation-gallery.controller';
import { InvitationGalleryService } from './invitation-gallery.service';

@Module({
  imports: [AuthModule, PrismaModule, MediaModule],
  controllers: [
    EventsController, TemplatesController, AudioLibraryController, InvitationPreviewManagementController,
    PublicInvitationPreviewController, InvitationDesignController, TemplateDesignOptionsController,
    InvitationCoverController, InvitationMusicController, InvitationGalleryController,
  ],
  providers: [EventsService, InvitationPreviewsService, InvitationDesignService, InvitationCoverService, InvitationMusicService, InvitationGalleryService],
  exports: [EventsService],
})
export class EventsModule {}

