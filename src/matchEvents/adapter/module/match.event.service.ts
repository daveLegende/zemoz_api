import {
    ConflictException,
    Injectable,
    Logger,
    NotFoundException,
  } from '@nestjs/common';
import { IMatchRepository } from '../../../match/domain';
import { ITeamRepository } from '../../../team/domain';
import { IPlayerRepository } from '../../../player/domain';
import { MatchEventDTO, UpdateMatchEventDto } from '../dto';
import { IMatchEventRepository, MatchEvent } from '../../../matchEvents/domain';
import { IMatchEventService } from '../../../matchEvents/app/module';
import { MatchEventFactory } from '../match.events.factory';
  
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';
import { DataSource } from 'typeorm';

  @Injectable()
  export class MatchEventService implements IMatchEventService {
    private readonly logger = new Logger();
    constructor(
      private eventRepository: IMatchEventRepository,
      private teamRepository: ITeamRepository,
      private playerRepository: IPlayerRepository,
      private matchRepository: IMatchRepository,
      private readonly dataSource: DataSource,
    ) {}
  
    async fetchAll(query?: PaginationQuery): Promise<PaginatedResult<MatchEvent>> {
      try {
        const where = query?.tournoiId ? { match: { tournoi: { id: query.tournoiId } } } : {};
        return await paginateQuery(this.eventRepository.events, query, {
            where,
            relations: { match: true, joueur: true, equipe: true }
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::MatchService.fetchAll');
        throw error;
      }
    }

  
    async fetchOne(id: string): Promise<MatchEvent> {
      try {
        const match = await this.eventRepository.events.findOne({
            where: { id: id },
            relations: { match: true, joueur: true, equipe: true }
        });
        if (match) {
          // const referee = await this.arbitreRepository.arbitres.findByIds(match.arbitres);
          // const domicile = await this.teamRepository.teams.findOneByID(match.home.id);
          // const exterieure = await this.teamRepository.teams.findOneByID(match.away.id);

        
          return match;
        }
        throw new NotFoundException('Match not found');
      } catch (error) {
        this.logger.error(error.message, 'ERROR::MatchService.fetchOne');
        throw error;
      }
    }
  
    async search(data: Partial<MatchEvent>): Promise<MatchEvent> {
      return await this.eventRepository.events.findOneBy({ ...data });
    }
  
    async add(data: MatchEventDTO): Promise<MatchEvent> {
      try {
        const { equipe, joueur, match } = data;

        const newMatch = await this.matchRepository.matchs.findOne({
            where: { id: match },
            relations: { poule: true, arbitres: true, events: true, tournoi: true }
        });
        
        const team = await this.teamRepository.teams.findOne({
          where: { id: equipe },
          relations: { poule: true }
        });

        const player = await this.playerRepository.players.findOne({
            where: { id: joueur },
            relations: { inscriptions: { team: true } }
        });
        
        if (!newMatch) {
            throw new NotFoundException('Match non trouvé');
        }
        if (!team) {
            throw new NotFoundException('Equipe non trouvée');
        }
        if (!player) {
            throw new NotFoundException('Jopueur non trouvé');
        }
        if (player.isSuspended) {
          throw new ConflictException('Un joueur suspendu ne peut pas apparaître dans un événement');
        }

        const tournoiId = newMatch.tournoi?.id;
        if (!tournoiId) {
          throw new ConflictException('Le match n’est rattaché à aucun tournoi');
        }
        const [tournamentTeam] = await this.dataSource.query(
          `SELECT id FROM tournament_teams
           WHERE tournament_id = $1 AND team_id = $2 AND status = 'approved'`,
          [tournoiId, equipe],
        );
        if (!tournamentTeam) {
          throw new ConflictException(
            'L’équipe n’est pas inscrite dans le tournoi du match',
          );
        }
        const roster = await this.dataSource.query(
          `SELECT id FROM tournament_rosters
           WHERE tournament_team_id = $1 AND player_id = $2
             AND joined_at <= $3
             AND (left_at IS NULL OR left_at >= $3)
           LIMIT 1`,
          [tournamentTeam.id, joueur, newMatch.date],
        );
        if (!roster.length) {
          throw new ConflictException(
            'Le joueur n’était pas dans l’effectif de cette équipe à la date du match',
          );
        }

        return await this.eventRepository.events.create(
            await MatchEventFactory.create(
              data,
              team,
              player,
              newMatch,
              tournamentTeam.id,
            )
        );
      } catch (error) {
        this.logger.error(error.message, 'ERROR::MatchService.add');
        throw error;
      }
    }
  
    async edit(data: UpdateMatchEventDto): Promise<MatchEvent> {
      try {
        void data;
        const events = new MatchEvent();
        return events;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::MatchService.editMatch');
  
        throw error;
      }
    }
  
    async setState(id: string): Promise<boolean> {
      void id;
      return false;
    }
  
    async remove(id: string): Promise<boolean> {
      try {
        const match = await this.eventRepository.events.findOne(({
          where: { id: id },
        }));
        if (match) {
          return await this.eventRepository.events.remove(match).then(() => true);
        }
        return false;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::MatchService.remove');
        return false;
      }
    }
  }
  