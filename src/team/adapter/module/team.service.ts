import {
    ConflictException,
    Inject,
    Injectable,
    Logger,
    NotFoundException,
  } from '@nestjs/common';
import { ITeamService } from '../../app/module';
import { ITeamRepository, Team } from '../../domain';
import { TeamAccoutDTO, UpdateTeamDTO } from '../dto';
import { TeamFactory } from '../team.factory';
import { PlayerFactory } from '../../../player/adapter/player.factory';
import { PlayerAccoutDTO } from '../../../player/adapter/dto';
import { IPlayerRepository, ITeamPlayerRepository } from '../../../player/domain';
import { TeamPlayerFactory } from '../../../player/adapter/team-player.factory';
import { IFileStorage } from '../../../shared/domain/file-storage.interface';
import { Express } from 'express';
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';
import { DataSource, In } from 'typeorm';
import { TeamEntity } from '../../framework/database/schema/team.entity';
import { PlayerEntity } from '../../../player/framework/database/schema/player.entity';
import { TeamPlayerEntity } from '../../../player/framework/database/schema/team-player.entity';
import { LicenceService } from '../../../competition/licence.service';


  @Injectable()
  export class TeamService implements ITeamService {
    private readonly logger = new Logger();
    constructor(
      private teamRepository: ITeamRepository,
      private playerRepository: IPlayerRepository,
      private teamPlayerRepository: ITeamPlayerRepository,
      @Inject('IFileStorage') private cloudinaryService: IFileStorage,
      private readonly dataSource: DataSource,
      private readonly licenceService: LicenceService,
    ) {}
  
    async fetchAll(
      query?: PaginationQuery,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<PaginatedResult<Team>> {
      try {
        let where: Record<string, unknown> | Record<string, unknown>[] = {};
        if (tournoiId && organizationId) {
          const tournamentTeamRows: Array<{ team_id: string }> = await this.dataSource.query(
            `SELECT tt.team_id
             FROM tournament_teams tt
             JOIN teams t ON t.id = tt.team_id
             WHERE tt.tournament_id = $1 AND tt.status = 'approved'
               AND t.created_by_organization_id = $2`,
            [tournoiId, organizationId],
          );
          const teamIds = tournamentTeamRows.map(({ team_id }) => team_id);
          where = teamIds.length
            ? { id: In(teamIds), createdByOrganizationId: organizationId }
            : { id: In([]) };
        } else if (tournoiId) {
          const tournamentTeamRows: Array<{ team_id: string }> = await this.dataSource.query(
            `SELECT team_id
             FROM tournament_teams
             WHERE tournament_id = $1 AND status = 'approved'`,
            [tournoiId],
          );
          const tournamentTeamIds = tournamentTeamRows.map(({ team_id }) => team_id);
          where = [
            { tournoi: { id: tournoiId } },
            ...(tournamentTeamIds.length ? [{ id: In(tournamentTeamIds) }] : []),
          ];
        }
        return await paginateQuery(this.teamRepository.teams, query, {
          where,
          relations: { inscriptions: { player: true }, poule: true },
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TeamService.fetchAll');
        throw error;
      }
    }
  
    async fetchOne(
      id: string,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<Team> {
      try {
        const where: any = { id: id };
        if (tournoiId) where.tournoi = { id: tournoiId };
        if (organizationId) where.createdByOrganizationId = organizationId;
        const team = await this.teamRepository.teams.findOne({
          where,
          relations: { poule: true, inscriptions: { player: true } },
        });
        if (team) {
          return TeamFactory.getTeam(team);
        }
        throw new NotFoundException('Team not found');
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TeamService.fetchOne');
        throw error;
      }
    }
  
    async search(data: Partial<Team>, tournoiId?: string): Promise<Team> {
      const where: any = { ...data };
      if (tournoiId) where.tournoi = { id: tournoiId };
      return await this.teamRepository.teams.findOne({ where });
    }
  
    async add(
      data: TeamAccoutDTO,
      file?: Express.Multer.File,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<Team> {
      try {
        let logoUrl: string | undefined;
        if (file) {
          logoUrl = await this.cloudinaryService.upload(file, 'teams');
        }

        return await this.dataSource.transaction(async (manager) => {
          const where: any = { name: data.name };
          if (tournoiId) where.tournoi = { id: tournoiId };
          const existed = await manager.findOne(TeamEntity, { where });
          if (existed) throw new ConflictException('Team already exist');

          const licenceNo = await this.licenceService.next(manager, 'team');
          const teamData = await TeamFactory.create({
            ...data,
            logo: logoUrl ?? data.logo,
          });
          const team = await manager.save(TeamEntity, {
            ...teamData,
            licenceNo,
            nameNormalized: this.normalize(data.name),
            city: data.commune ?? null,
            cityNormalized: this.normalize(data.commune ?? ''),
            logoUrl: logoUrl ?? data.logo ?? null,
            isActive: true,
            createdByOrganizationId: organizationId ?? null,
            tournoi: tournoiId ? { id: tournoiId } : null,
          });

          if (tournoiId) {
            await manager.query(
              `INSERT INTO tournament_teams (tournament_id, team_id, status)
               VALUES ($1, $2, 'approved')`,
              [tournoiId, team.id],
            );
          }

          for (const joueur of data.joueurs ?? []) {
            const playerDTO = new PlayerAccoutDTO();
            Object.assign(playerDTO, joueur);
            playerDTO.team = team.id;

            const playerWhere: any = { name: playerDTO.name };
            if (playerDTO.phone) playerWhere.phone = playerDTO.phone;
            let player = await manager.findOne(PlayerEntity, {
              where: playerWhere,
            });
            if (!player) {
              const playerData = await PlayerFactory.create(playerDTO);
              const [firstName, ...lastNameParts] = playerDTO.name
                .trim()
                .split(/\s+/);
              const suspects = await manager.query(
                `SELECT id FROM players
                 WHERE merged_into IS NULL AND (
                   lower(unaccent(coalesce(first_name, name))) =
                     lower(unaccent($1))
                   OR (phone IS NOT NULL AND phone = $2)
                   OR similarity(lower(unaccent(coalesce(first_name, '') || ' ' ||
                                                  coalesce(last_name, ''))),
                                 lower(unaccent($1))) > 0.5
                 ) LIMIT 1`,
                [playerDTO.name, playerDTO.phone ?? null],
              );
              player = await manager.save(PlayerEntity, {
                ...playerData,
                licenceNo: await this.licenceService.next(manager, 'player'),
                firstName,
                lastName: lastNameParts.join(' ') || null,
                photoUrl: playerData.avatar ?? null,
                needsReview: suspects.length > 0,
                createdByOrganizationId: organizationId ?? null,
              });
            }

            const already = await manager.findOne(TeamPlayerEntity, {
              where: { player: { id: player.id }, team: { id: team.id } },
            });
            if (!already) {
              await manager.save(
                TeamPlayerEntity,
                TeamPlayerFactory.create(player, team, playerDTO),
              );
            } else if (already.leftAt) {
              already.leftAt = null;
              already.joinedAt = new Date();
              await manager.save(TeamPlayerEntity, already);
            }
          }
          return manager.findOne(TeamEntity, {
            where: { id: team.id },
            relations: { inscriptions: { player: true }, poule: true },
          });
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TeamService.add');
        throw error;
      }
    }
  
    async edit(
      data: UpdateTeamDTO,
      file?: Express.Multer.File,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<Team> {
      try {
        const where: any = { id: data.id };
        if (tournoiId) where.tournoi = { id: tournoiId };
        if (organizationId) where.createdByOrganizationId = organizationId;
        const team = await this.teamRepository.teams.findOne({
          where,
          relations: { poule: true, inscriptions: { player: true } },
        });
        if (!team) throw new NotFoundException();

        let logoUrl: string | undefined;
        if (file) {
          logoUrl = await this.cloudinaryService.upload(file, 'teams');
        }

        const updated = TeamFactory.update(team, { ...data, logo: logoUrl });
        if (data.name !== undefined) updated.nameNormalized = this.normalize(data.name);
        if (data.commune !== undefined) {
          updated.city = data.commune;
          updated.cityNormalized = this.normalize(data.commune ?? '');
        }
        if (logoUrl !== undefined) updated.logoUrl = logoUrl;
        return await this.teamRepository.teams.update(updated);
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TeamService.editTeam');
        throw error;
      }
    }
  
    async setState(id: string, tournoiId?: string): Promise<boolean> {
      const where: any = { id };
      if (tournoiId) where.tournoi = { id: tournoiId };
      const team = await this.teamRepository.teams.findOne({ where });
      if (!team) throw new NotFoundException('Équipe introuvable');
      team.isActive = !team.isActive;
      await this.teamRepository.teams.update(team);
      return true;
    }
  
    async remove(
      id: string,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<boolean> {
      try {
        if (organizationId && tournoiId) {
          const rows = await this.dataSource.query(
            `UPDATE tournament_teams tt
             SET status = 'withdrawn', decided_at = now()
             FROM teams t
             WHERE tt.team_id = t.id AND tt.team_id = $1
               AND tt.tournament_id = $2 AND tt.status = 'approved'
               AND t.created_by_organization_id = $3
             RETURNING tt.id`,
            [id, tournoiId, organizationId],
          );
          return rows.length > 0;
        }

        const where: any = { id: id };
        if (tournoiId) where.tournoi = { id: tournoiId };
        const Team = await this.teamRepository.teams.findOne({
          where,
          relations: { poule: true, inscriptions: { player: true } },
          order: { createdAt: 'ASC' }
        });
        if (Team) {
          return await this.teamRepository.teams.remove(Team).then(() => true);
        }
        return false;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TeamService.remove');
        return false;
      }
    }

    private normalize(value: string): string {
      return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
    }
  }