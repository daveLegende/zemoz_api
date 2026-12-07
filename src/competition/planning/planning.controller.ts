import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AccountGuard } from '../../account/adapter/guard/account.guard';
import { TournamentPlanningGuard } from './planning.guard';
import {
  GroupGenerationResponse,
  MatchGenerationResponse,
  TournamentPlanningService,
} from './planning.service';

@ApiTags('tournament planning')
@ApiBearerAuth()
@UseGuards(AccountGuard, TournamentPlanningGuard)
@Controller('tournaments/:tournamentId/planning')
export class TournamentPlanningController {
  constructor(private readonly planningService: TournamentPlanningService) {}

  @Post('groups/generate')
  @ApiOperation({
    summary: 'Créer automatiquement les poules du tournoi',
    description:
      'Répartit équitablement et aléatoirement les équipes dont la participation est approuvée.',
  })
  @ApiParam({ name: 'tournamentId', description: 'Identifiant du tournoi' })
  @ApiResponse({
    status: 201,
    description: 'Poules créées ou déjà existantes.',
  })
  generateGroups(
    @Param('tournamentId') tournamentId: string,
  ): Promise<GroupGenerationResponse> {
    return this.planningService.generateGroups(tournamentId);
  }

  @Post('matches/generate')
  @ApiOperation({
    summary: 'Générer le calendrier des matchs de poule',
    description:
      'Crée les rencontres aller simple avec la méthode du cercle. Les dates sont provisoires et les terrains restent à définir.',
  })
  @ApiParam({ name: 'tournamentId', description: 'Identifiant du tournoi' })
  @ApiResponse({
    status: 201,
    description: 'Calendrier généré ou déjà existant.',
  })
  generateMatches(
    @Param('tournamentId') tournamentId: string,
  ): Promise<MatchGenerationResponse> {
    return this.planningService.generateMatches(tournamentId);
  }
}
