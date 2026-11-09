import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CloudinaryModule } from '../shared/infrastructure/cloudinary/cloudinary.module';
import {
  CompetitionAdminController,
  CompetitionController,
  CompetitionReviewQueueController,
  OrganizationRegistrationController,
  PublicLicenceController,
  PublicRegistrationController,
} from './competition.controller';
import {
  OrganizationTournamentInviteController,
  PublicTournamentInviteController,
} from './tournament-invite.controller';
import { TournamentInviteEntity } from './tournament-invite.entity';
import { TournamentInviteService } from './tournament-invite.service';
import { CompetitionService } from './competition.service';
import { TournoiGuard } from '../tournoi/adapter/guard/tournoi.guard';
import {
  OrganizationRoleGuard,
  RegistrationReviewGuard,
  TeamStaffGuard,
} from './competition.guard';
import { LicenceService } from './licence.service';
import {
  NOTIFICATION_SERVICE,
  NoopNotificationService,
} from './notification.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TournamentInviteEntity]),
    CloudinaryModule,
  ],
  controllers: [
    PublicRegistrationController,
    PublicTournamentInviteController,
    PublicLicenceController,
    CompetitionAdminController,
    OrganizationRegistrationController,
    OrganizationTournamentInviteController,
    CompetitionController,
    CompetitionReviewQueueController,
  ],
  providers: [
    CompetitionService,
    TournamentInviteService,
    LicenceService,
    TeamStaffGuard,
    OrganizationRoleGuard,
    RegistrationReviewGuard,
    TournoiGuard,
    { provide: NOTIFICATION_SERVICE, useClass: NoopNotificationService },
  ],
  exports: [CompetitionService, LicenceService],
})
export class CompetitionModule {}
