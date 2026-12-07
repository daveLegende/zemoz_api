import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AccountGuard } from '../account/adapter/guard/account.guard';
import { Roles } from '../account/adapter/guard/require-role.decorator';
import { PlatformRole } from '../account/domain/account.enum';
import { TournoiGuard } from '../tournoi/adapter/guard/tournoi.guard';
import {
  ApproveRegistrationDto,
  CreateParticipationDto,
  CreateTeamPlayerInvitationDto,
  CreateTransferDto,
  DecideParticipationDto,
  DecideTransferDto,
  ListRegistrationRequestsDto,
  MergePlayersDto,
  RegistrationRequestDto,
  RegistrationReviewDto,
  ReviewPlayerDto,
  OrganizationLimitsDto,
  DecideTeamClaimDto,
  CancelReviewEntityDto,
} from './competition.dto';
import {
  OrganizationRoleGuard,
  RegistrationReviewGuard,
  TeamStaffGuard,
} from './competition.guard';
import { CompetitionService } from './competition.service';

@ApiTags('registration requests')
@Controller('public/tournaments/:id/registration-requests')
export class PublicRegistrationController {
  constructor(private readonly competitionService: CompetitionService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  create(
    @Param('id') tournamentId: string,
    @Body() body: RegistrationRequestDto,
  ) {
    return this.competitionService.createRegistrationRequest(
      tournamentId,
      body,
    );
  }
}

@ApiTags('competition administration')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Roles(PlatformRole.SUPER_ADMIN)
@Controller('admin')
export class CompetitionAdminController {
  constructor(private readonly competitionService: CompetitionService) {}

  @Get('registration-requests')
  listRegistrationRequests(@Query() filters: ListRegistrationRequestsDto) {
    return this.competitionService.listRegistrationRequests(filters);
  }

  @Get('registration-requests/:id')
  getRegistrationRequest(@Param('id') id: string) {
    return this.competitionService.getRegistrationRequest(id);
  }

  @Post('registration-requests/:id/approve')
  approveRegistrationRequest(
    @Param('id') id: string,
    @Body() choices: ApproveRegistrationDto,
    @Req() request: any,
  ) {
    return this.competitionService.approveRegistrationRequest(
      id,
      request.account,
      choices,
      { superAdmin: true },
    );
  }

  @Post('registration-requests/:id/reject')
  rejectRegistrationRequest(
    @Param('id') id: string,
    @Body() body: RegistrationReviewDto,
    @Req() request: any,
  ) {
    return this.competitionService.updateRegistrationRequest(
      id,
      'rejected',
      body.reviewNote,
      request.account,
      { superAdmin: true },
    );
  }

  @Post('registration-requests/:id/needs-info')
  requestMoreInformation(
    @Param('id') id: string,
    @Body() body: RegistrationReviewDto,
    @Req() request: any,
  ) {
    return this.competitionService.updateRegistrationRequest(
      id,
      'needs_info',
      body.reviewNote,
      request.account,
      { superAdmin: true },
    );
  }

  @Get('players/duplicates')
  listPlayerDuplicates() {
    return this.competitionService.listPlayerDuplicates();
  }

  @Post('players/merge')
  mergePlayers(@Body() body: MergePlayersDto, @Req() request: any) {
    return this.competitionService.mergePlayers(
      body.keepId,
      body.mergeId,
      request.account,
    );
  }

  @Post('team-player-invitations/:id/approve')
  approveTeamPlayerInvitation(@Param('id') id: string) {
    return this.competitionService.approveTeamPlayerInvitation(id);
  }
}

@ApiTags('organization registration review')
@ApiBearerAuth()
@UseGuards(AccountGuard, RegistrationReviewGuard)
@Controller('organizations/:orgId/tournaments/:id/registration-requests')
export class OrganizationRegistrationController {
  constructor(private readonly competitionService: CompetitionService) {}

  @Get()
  list(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Query() filters: ListRegistrationRequestsDto,
    @Req() request: any,
  ) {
    return this.competitionService.listOrganizationRegistrationRequests(
      organizationId,
      tournamentId,
      filters,
      request.account,
    );
  }

  @Get(':requestId')
  get(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Param('requestId') requestId: string,
    @Req() request: any,
  ) {
    return this.competitionService.getOrganizationRegistrationRequest(
      organizationId,
      tournamentId,
      requestId,
      request.account,
    );
  }

  @Post(':requestId/approve')
  approve(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Param('requestId') requestId: string,
    @Body() choices: ApproveRegistrationDto,
    @Req() request: any,
  ) {
    return this.competitionService.approveRegistrationRequest(
      requestId,
      request.account,
      choices,
      {
        organizationId,
        tournamentId,
        superAdmin: request.account.platformRole === PlatformRole.SUPER_ADMIN,
      },
    );
  }

  @Post(':requestId/reject')
  reject(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Param('requestId') requestId: string,
    @Body() body: RegistrationReviewDto,
    @Req() request: any,
  ) {
    return this.competitionService.updateRegistrationRequest(
      requestId,
      'rejected',
      body.reviewNote,
      request.account,
      {
        organizationId,
        tournamentId,
        superAdmin: request.account.platformRole === PlatformRole.SUPER_ADMIN,
      },
    );
  }

  @Post(':requestId/needs-info')
  needsInfo(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Param('requestId') requestId: string,
    @Body() body: RegistrationReviewDto,
    @Req() request: any,
  ) {
    return this.competitionService.updateRegistrationRequest(
      requestId,
      'needs_info',
      body.reviewNote,
      request.account,
      {
        organizationId,
        tournamentId,
        superAdmin: request.account.platformRole === PlatformRole.SUPER_ADMIN,
      },
    );
  }
}

@ApiTags('teams and tournament participation')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller()
export class CompetitionController {
  constructor(private readonly competitionService: CompetitionService) {}

  @Get('me/teams')
  getMyTeams(@Req() request: any) {
    return this.competitionService.getMyTeams(request.account.id);
  }

  @Post('tournaments/:id/participations')
  @UseGuards(TeamStaffGuard)
  createParticipation(
    @Param('id') tournamentId: string,
    @Body() body: CreateParticipationDto,
  ) {
    return this.competitionService.createParticipation(tournamentId, body);
  }

  @Patch('organizations/:orgId/tournaments/:id/participations/:ptId')
  @UseGuards(OrganizationRoleGuard)
  decideParticipation(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Param('ptId') participationId: string,
    @Body() body: DecideParticipationDto,
    @Req() request: any,
  ) {
    return this.competitionService.decideParticipation(
      organizationId,
      tournamentId,
      participationId,
      body,
      request.account,
    );
  }

  @Post('teams/:id/players')
  @UseGuards(TeamStaffGuard)
  createTeamPlayerInvitation(
    @Param('id') teamId: string,
    @Body() body: CreateTeamPlayerInvitationDto,
    @Req() request: any,
  ) {
    return this.competitionService.addTeamPlayerInvitation(
      teamId,
      body,
      request.account.id,
    );
  }

  @Post('tournaments/:id/transfers')
  createTransfer(
    @Param('id') tournamentId: string,
    @Body() body: CreateTransferDto,
    @Req() request: any,
  ) {
    return this.competitionService.createTransfer(
      tournamentId,
      body,
      request.account,
    );
  }

  @Get('tournaments/:id/transfer-teams')
  @UseGuards(TournoiGuard)
  getTransferTeams(@Param('id') tournamentId: string) {
    return this.competitionService.listTransferTeams(tournamentId);
  }

  @Get('tournaments/:id/transfers')
  @UseGuards(TournoiGuard)
  getTransfers(@Param('id') tournamentId: string) {
    return this.competitionService.listTransfers(tournamentId);
  }

  @Patch('organizations/:orgId/tournaments/:id/transfers/:transferId')
  @UseGuards(OrganizationRoleGuard)
  decideTransfer(
    @Param('id') tournamentId: string,
    @Param('transferId') transferId: string,
    @Body() body: DecideTransferDto,
    @Req() request: any,
  ) {
    return this.competitionService.decideTransfer(
      tournamentId,
      transferId,
      body,
      request.account,
    );
  }

  @Patch('players/:id/review')
  reviewPlayer(
    @Param('id') playerId: string,
    @Body() body: ReviewPlayerDto,
    @Req() request: any,
  ) {
    return this.competitionService.reviewPlayer(
      playerId,
      body.resolved,
      request.account,
    );
  }

  @Post('teams/:teamId/claims/:claimId/decide')
  @UseGuards(TeamStaffGuard)
  decideTeamClaimAsStaff(
    @Param('teamId') teamId: string,
    @Param('claimId') claimId: string,
    @Body() body: DecideTeamClaimDto,
    @Req() request: any,
  ) {
    return this.competitionService.decideTeamClaim(
      claimId,
      body,
      request.account,
      { teamId, superAdmin: false },
    );
  }
}

@ApiTags('public licences')
@Controller('public/licences')
export class PublicLicenceController {
  constructor(private readonly competitionService: CompetitionService) {}

  @Get(':licenceNo')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  get(@Param('licenceNo') licenceNo: string) {
    return this.competitionService.lookupPublicLicence(licenceNo);
  }
}

@ApiTags('super-admin review queue')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Roles(PlatformRole.SUPER_ADMIN)
@Controller('admin')
export class CompetitionReviewQueueController {
  constructor(private readonly competitionService: CompetitionService) {}

  @Get('review-queue')
  getReviewQueue() {
    return this.competitionService.getReviewQueue();
  }

  @Post('review-queue/cancel-creation')
  cancelCreation(@Body() body: CancelReviewEntityDto, @Req() request: any) {
    return this.competitionService.cancelCreatedEntity(
      body.entityType,
      body.entityId,
      body.reason,
      request.account,
    );
  }

  @Get('organizations/:orgId/limits')
  getOrganizationLimits(@Param('orgId') organizationId: string) {
    return this.competitionService.getOrganizationLimits(organizationId);
  }

  @Post('review-queue/players/:id/suspend')
  suspendPlayer(@Param('id') id: string, @Req() request: any) {
    return this.competitionService.setPlayerSuspension(
      id,
      true,
      request.account,
    );
  }

  @Post('review-queue/players/:id/unsuspend')
  unsuspendPlayer(@Param('id') id: string, @Req() request: any) {
    return this.competitionService.setPlayerSuspension(
      id,
      false,
      request.account,
    );
  }

  @Post('review-queue/teams/:id/suspend')
  suspendTeam(@Param('id') id: string, @Req() request: any) {
    return this.competitionService.setTeamSuspension(
      id,
      false,
      request.account,
    );
  }

  @Post('review-queue/teams/:id/unsuspend')
  unsuspendTeam(@Param('id') id: string, @Req() request: any) {
    return this.competitionService.setTeamSuspension(id, true, request.account);
  }

  @Post('team-claims/:id/decide')
  decideTeamClaim(
    @Param('id') id: string,
    @Body() body: DecideTeamClaimDto,
    @Req() request: any,
  ) {
    return this.competitionService.decideTeamClaim(id, body, request.account, {
      superAdmin: true,
    });
  }

  @Patch('organizations/:orgId/limits')
  setOrganizationLimits(
    @Param('orgId') organizationId: string,
    @Body() body: OrganizationLimitsDto,
    @Req() request: any,
  ) {
    return this.competitionService.setOrganizationLimits(
      organizationId,
      body,
      request.account,
    );
  }
}
