import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { MatchEntity } from '../../match/framework/database/schema/match.entity';
import { MatchState, MatchType } from '../../match/domain/match.enum';
import { MatchGateway } from '../../match/adapter/module/match.gateway';
import { PouleEntity } from '../../poule/framework/database/schema/poule.entity';
import { TeamEntity } from '../../team/framework/database/schema/team.entity';
import { TournoiEntity } from '../../tournoi/framework/database/schema/tournoi.entity';
import { distributeTeams, generateRoundRobin } from './planning.algorithms';

interface ApprovedTeamRow {
  id: string;
  name: string;
}

export interface GroupGenerationResponse {
  tournamentId: string;
  groups: PouleEntity[];
  created: boolean;
}

export interface MatchGenerationResponse {
  tournamentId: string;
  matches: MatchEntity[];
  created: boolean;
  schedulingNote: string;
}

@Injectable()
export class TournamentPlanningService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly matchGateway: MatchGateway,
  ) {}

  async generateGroups(tournamentId: string): Promise<GroupGenerationResponse> {
    const result = await this.dataSource.transaction<{
      groups: PouleEntity[];
      created: boolean;
    }>(async (manager) => {
      await this.lockTournament(manager, tournamentId);
      const teams = await this.getApprovedTeams(manager, tournamentId);
      this.requireEnoughTeams(teams.length);

      const existingGroups = await manager.getRepository(PouleEntity).find({
        where: { tournoi: { id: tournamentId } },
        relations: { equipes: true },
        order: { name: 'ASC' },
      });

      if (existingGroups.length) {
        const assignments = await manager.query(
          `SELECT t.id, p.id AS "groupId"
           FROM tournament_teams tt
           JOIN teams t ON t.id = tt.team_id
           LEFT JOIN poules p ON p.id = t."pouleId"
             AND p.tournoi_id = tt.tournament_id
           WHERE tt.tournament_id = $1 AND tt.status = 'approved'`,
          [tournamentId],
        );
        if (
          assignments.length === teams.length &&
          assignments.every((assignment) => assignment.groupId)
        ) {
          const approvedTeamIds = new Set(teams.map((team) => team.id));
          return {
            groups: existingGroups.map((group) => ({
              ...group,
              equipes: (group.equipes ?? []).filter((team) =>
                approvedTeamIds.has(team.id),
              ),
            })),
            created: false,
          };
        }
        throw new ConflictException(
          'Des poules existent déjà et leur composition est incomplète. Modifiez-les avant de relancer la génération.',
        );
      }

      const assignments = distributeTeams(teams.map((team) => team.id));
      const groups: PouleEntity[] = [];
      for (let index = 0; index < assignments.length; index += 1) {
        const group = manager.getRepository(PouleEntity).create({
          name: `Poule ${String.fromCharCode(65 + index)}`,
          tournoi: { id: tournamentId } as TournoiEntity,
        });
        const savedGroup = await manager.getRepository(PouleEntity).save(group);
        for (const teamId of assignments[index]) {
          await manager
            .getRepository(TeamEntity)
            .update({ id: teamId }, { poule: savedGroup });
        }
        groups.push({
          ...savedGroup,
          equipes: assignments[index].map((id) =>
            teams.find((team) => team.id === id),
          ) as TeamEntity[],
        });
      }
      return { groups, created: true };
    });

    if (result.created) {
      this.emitPlanningUpdate(tournamentId, 'groupsGenerated', {
        groups: result.groups,
      });
    }
    return { tournamentId, groups: result.groups, created: result.created };
  }

  async generateMatches(
    tournamentId: string,
  ): Promise<MatchGenerationResponse> {
    const result = await this.dataSource.transaction<{
      matches: MatchEntity[];
      created: boolean;
    }>(async (manager) => {
      await this.lockTournament(manager, tournamentId);
      const teams = await this.getApprovedTeams(manager, tournamentId);
      this.requireEnoughTeams(teams.length);

      const groups = await manager.getRepository(PouleEntity).find({
        where: { tournoi: { id: tournamentId } },
        relations: { equipes: true },
        order: { name: 'ASC' },
      });
      const approvedTeamIds = new Set(teams.map((team) => team.id));
      const groupTeams = groups.map((group) => ({
        group,
        teamIds: (group.equipes ?? [])
          .map((team) => team.id)
          .filter((id) => approvedTeamIds.has(id))
          .sort(),
      }));
      const assignedIds = groupTeams.flatMap(({ teamIds }) => teamIds);
      if (
        !groups.length ||
        assignedIds.length !== teams.length ||
        new Set(assignedIds).size !== teams.length ||
        groupTeams.some(({ teamIds }) => teamIds.length < 2)
      ) {
        throw new BadRequestException(
          'Créez des poules complètes avec les équipes approuvées avant de générer le calendrier.',
        );
      }

      const fixtures = groupTeams.flatMap(({ group, teamIds }) =>
        generateRoundRobin(teamIds).map((fixture) => ({
          group,
          ...fixture,
        })),
      );
      const existingMatches = await manager.getRepository(MatchEntity).find({
        where: { tournoi: { id: tournamentId }, type: MatchType.POULE },
        relations: { home: true, away: true, poule: true },
        order: { journee: 'ASC', date: 'ASC' },
      });
      if (existingMatches.length) {
        if (existingMatches.length === fixtures.length) {
          return { matches: existingMatches, created: false };
        }
        throw new ConflictException(
          'Des matchs de poule existent déjà en nombre incomplet. Aucun doublon n’a été créé.',
        );
      }

      const firstMatchDay = new Date();
      firstMatchDay.setUTCHours(0, 0, 0, 0);
      firstMatchDay.setUTCDate(firstMatchDay.getUTCDate() + 1);
      const matches: MatchEntity[] = [];
      for (const fixture of fixtures) {
        const date = new Date(firstMatchDay);
        date.setUTCDate(date.getUTCDate() + fixture.roundNumber - 1);
        date.setUTCHours(12, 0, 0, 0);
        const match = manager.getRepository(MatchEntity).create({
          tournoi: { id: tournamentId } as TournoiEntity,
          poule: fixture.group,
          home: { id: fixture.homeTeamId } as TeamEntity,
          away: { id: fixture.awayTeamId } as TeamEntity,
          type: MatchType.POULE,
          etat: MatchState.A_VENIR,
          journee: fixture.roundNumber,
          date,
          lieu: 'À définir',
        });
        matches.push(match);
      }
      const savedMatches = await manager
        .getRepository(MatchEntity)
        .save(matches);
      return { matches: savedMatches, created: true };
    });

    if (result.created) {
      this.emitPlanningUpdate(tournamentId, 'matchesGenerated', {
        matchCount: result.matches.length,
      });
    }
    return {
      tournamentId,
      matches: result.matches,
      created: result.created,
      schedulingNote:
        'Les dates sont provisoires et le terrain reste à définir pour chaque match.',
    };
  }

  private async lockTournament(
    manager: EntityManager,
    tournamentId: string,
  ): Promise<void> {
    const tournaments = await manager.query(
      'SELECT id FROM tournois WHERE id = $1 FOR UPDATE',
      [tournamentId],
    );
    if (!tournaments.length) throw new NotFoundException('Tournoi introuvable');
  }

  private getApprovedTeams(
    manager: EntityManager,
    tournamentId: string,
  ): Promise<ApprovedTeamRow[]> {
    return manager.query(
      `SELECT t.id, t.name
       FROM tournament_teams tt
       JOIN teams t ON t.id = tt.team_id
       WHERE tt.tournament_id = $1 AND tt.status = 'approved'
       ORDER BY tt.created_at ASC, t.id ASC
       FOR UPDATE OF tt`,
      [tournamentId],
    );
  }

  private requireEnoughTeams(count: number): void {
    if (count < 3) {
      throw new BadRequestException(
        'Au moins 3 équipes approuvées sont nécessaires pour créer les poules.',
      );
    }
  }

  private emitPlanningUpdate(
    tournamentId: string,
    event: string,
    payload: Record<string, unknown>,
  ): void {
    this.matchGateway.server
      ?.to(MatchGateway.tournamentRoom(tournamentId))
      .emit('planningUpdated', { event, tournamentId, ...payload });
  }
}
