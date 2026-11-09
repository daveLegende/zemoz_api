import {
    ConflictException,
    Injectable,
    Logger,
    NotFoundException,
  } from '@nestjs/common';
import { IPlayerService } from '../../app/module';
import { IPlayerRepository, ITeamPlayerRepository, Player, PlayerTournamentStats, TeamPlayer } from '../../domain';
import { PlayerAccoutDTO, TeamPlayerInputDTO, UpdatePlayerDTO, UpdateTeamPlayerDTO } from '../dto';
import { PlayerFactory } from '../player.factory';
import { TeamPlayerFactory } from '../team-player.factory';
import { ITeamRepository } from '../../../team/domain';
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';
import { DataSource } from 'typeorm';
import { PlayerEntity } from '../../framework/database/schema/player.entity';
import { TeamPlayerEntity } from '../../framework/database/schema/team-player.entity';
import { Express } from 'express';
import { LicenceService } from '../../../competition/licence.service';

  @Injectable()
  export class PlayerService implements IPlayerService {
    private readonly logger = new Logger();
    constructor(
      private playerRepository: IPlayerRepository,
      private teamPlayerRepository: ITeamPlayerRepository,
      private teamRepository: ITeamRepository,
      private dataSource: DataSource,
      private readonly licenceService: LicenceService,
    ) {}

    async fetchAll(query?: PaginationQuery): Promise<PaginatedResult<Player>> {
      try {
        const where = query?.tournoiId ? { inscriptions: { team: { tournoi: { id: query.tournoiId } } } } : {};
        return await paginateQuery(this.playerRepository.players, query, {
          where,
          relations: { inscriptions: { team: { tournoi: true } } },
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::playerService.fetchAll');
        throw error;
      }
    }

    async fetchOne(id: string): Promise<Player> {
      try {
        const player = await this.playerRepository.players.findOne({
          where: { id: id },
          relations: { inscriptions: { team: { tournoi: true } } },
        });
        if (player) {
          return player;
        }
        throw new NotFoundException('Player not found');
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.fetchOne');
        throw error;
      }
    }

    async fetchByTournoi(tournoiId: string): Promise<TeamPlayer[]> {
      try {
        const rows: Array<Record<string, unknown>> = await this.dataSource.query(
          `SELECT tr.id AS registration_id,
                  tr.jersey_number,
                  tr.joined_at AS roster_joined_at,
                  tp.poste,
                  tp.buts,
                  tp.passes,
                  tp.statut,
                  p.id AS player_id,
                  p.name AS player_name,
                  p.licence_no AS player_licence_no,
                  p.first_name,
                  p.last_name,
                  p.age,
                  p.phone,
                  p.avatar,
                  p.photo_url,
                  p.position,
                  p."createdAt" AS player_created_at,
                  p."updatedAt" AS player_updated_at,
                  p.deleted_at AS player_deleted_at,
                  t.id AS team_id,
                  t.name AS team_name,
                  t.licence_no AS team_licence_no,
                  t.coach AS team_coach,
                  t.commune AS team_commune,
                  t.logo_url AS team_logo_url,
                  t."createdAt" AS team_created_at,
                  t."updatedAt" AS team_updated_at,
                  t.deleted_at AS team_deleted_at
           FROM tournament_rosters tr
           JOIN tournament_teams tt
             ON tt.id = tr.tournament_team_id
            AND tt.tournament_id = tr.tournament_id
           JOIN players p ON p.id = tr.player_id
           JOIN teams t ON t.id = tt.team_id
           LEFT JOIN team_players tp
             ON tp.player_id = tr.player_id
            AND tp.team_id = tt.team_id
            AND tp.deleted_at IS NULL
              AND tp.left_at IS NULL
           WHERE tr.tournament_id = $1
             AND tr.left_at IS NULL
             AND tt.status = 'approved'
             AND p.deleted_at IS NULL
             AND p.is_suspended = false
             AND p.merged_into IS NULL
           ORDER BY t.name, p.name`,
          [tournoiId],
        );

        return rows.map((row) => ({
          id: String(row.registration_id),
          numeroMaillot: row.jersey_number == null ? undefined : Number(row.jersey_number),
          poste: typeof row.poste === 'string' ? row.poste : undefined,
          buts: Number(row.buts ?? 0),
          passes: Number(row.passes ?? 0),
          statut: typeof row.statut === 'string' ? row.statut : 'ACTIF',
          createdAt: row.roster_joined_at as Date | undefined,
          updatedAt: row.roster_joined_at as Date | undefined,
          joinedAt: row.roster_joined_at as Date | undefined,
          player: {
            id: String(row.player_id),
            name: String(row.player_name ?? ''),
            licenceNo: typeof row.player_licence_no === 'string' ? row.player_licence_no : undefined,
            firstName: typeof row.first_name === 'string' ? row.first_name : undefined,
            lastName: typeof row.last_name === 'string' ? row.last_name : undefined,
            age: Number(row.age ?? 0),
            phone: typeof row.phone === 'string' ? row.phone : undefined,
            avatar: typeof row.avatar === 'string' ? row.avatar : undefined,
            photoUrl: typeof row.photo_url === 'string' ? row.photo_url : undefined,
            position: typeof row.position === 'string' ? row.position : undefined,
            createdAt: row.player_created_at as Date | undefined,
            updatedAt: row.player_updated_at as Date | undefined,
            deletedAt: row.player_deleted_at as Date | null | undefined,
          },
          team: {
            id: String(row.team_id),
            name: String(row.team_name ?? ''),
            licenceNo: typeof row.team_licence_no === 'string' ? row.team_licence_no : undefined,
            coach: typeof row.team_coach === 'string' ? row.team_coach : undefined,
            commune: typeof row.team_commune === 'string' ? row.team_commune : undefined,
            logoUrl: typeof row.team_logo_url === 'string' ? row.team_logo_url : undefined,
            createdAt: row.team_created_at as Date | undefined,
            updatedAt: row.team_updated_at as Date | undefined,
            deletedAt: row.team_deleted_at as Date | null | undefined,
          },
        }));
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.fetchByTournoi');
        throw error;
      }
    }

    async fetchTournamentStats(tournoiId: string): Promise<PlayerTournamentStats[]> {
      const inscriptions = await this.fetchByTournoi(tournoiId);
      const statsByPlayer = new Map<string, PlayerTournamentStats>();

      for (const inscription of inscriptions) {
        const player = inscription.player;
        if (!player) continue;

        let stats = statsByPlayer.get(player.id);
        if (!stats) {
          stats = {
            player: {
              id: player.id,
              name: player.name,
              firstName: player.firstName,
              lastName: player.lastName,
              licenceNo: player.licenceNo,
              photoUrl: player.photoUrl,
            },
            totalButs: 0,
            totalPasses: 0,
            teams: [],
          };
          statsByPlayer.set(player.id, stats);
        }

        stats.totalButs += Number(inscription.buts ?? 0);
        stats.totalPasses += Number(inscription.passes ?? 0);
        if (
          inscription.team &&
          !stats.teams.some((team) => team.id === inscription.team.id)
        ) {
          stats.teams.push({
            id: inscription.team.id,
            name: inscription.team.name,
          });
        }
      }

      return [...statsByPlayer.values()].sort(
        (a, b) =>
          b.totalButs - a.totalButs ||
          b.totalPasses - a.totalPasses ||
          a.player.name.localeCompare(b.player.name),
      );
    }

    async fetchPlayerHistory(playerId: string): Promise<TeamPlayer[]> {
      try {
        const player = await this.playerRepository.players.findOneBy({ id: playerId });
        if (!player) {
          throw new NotFoundException('Player not found');
        }
        return await this.teamPlayerRepository.inscriptions.find({
          where: { player: { id: playerId } },
          relations: { player: true, team: { tournoi: true } },
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.fetchPlayerHistory');
        throw error;
      }
    }

    async search(data: Partial<Player>): Promise<Player> {
      return await this.playerRepository.players.findOneBy({ ...data });
    }

    async add(data: PlayerAccoutDTO, file?: Express.Multer.File): Promise<Player> {
      try {
        const { name, phone, team } = data;
        const equipe = await this.teamRepository.teams.findOne({
          where: { id: team },
          relations: { tournoi: true },
        });
        if (!equipe) {
          throw new NotFoundException('Équipe introuvable');
        }

        let existed: Player;
        if (phone) {
          existed = await this.playerRepository.players.findOne({
            where: { name, phone },
          });
        } else {
          this.logger.warn(
            `Recherche du joueur "${name}" par nom seul (téléphone non fourni)`,
          );
          existed = await this.playerRepository.players.findOne({
            where: { name },
          });
        }

        if (existed) {
          const already = await this.teamPlayerRepository.inscriptions.findOne({
            where: { player: { id: existed.id }, team: { id: equipe.id } },
          });
          if (already) {
            throw new ConflictException('Le joueur est déjà inscrit dans cette équipe');
          }
        }

        return await this.dataSource.transaction(async (manager) => {
          let player = existed;
          if (!player) {
            const playerData = await PlayerFactory.create(data);
            if (file) {
              playerData.avatar = file.originalname; // sera remplacé par URL Cloudinary si besoin
            }
            const [firstName, ...lastNameParts] = name.trim().split(/\s+/);
            const licenceNo = await this.licenceService.next(manager, 'player');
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
              [name, phone ?? null],
            );
            player = await manager.save(
              PlayerEntity,
              {
                ...playerData,
                licenceNo,
                firstName,
                lastName: lastNameParts.join(' ') || null,
                photoUrl: playerData.avatar ?? null,
                needsReview: suspects.length > 0,
              },
            );
          }

          const inscription = TeamPlayerFactory.create(player, equipe, data);
          await manager.save(TeamPlayerEntity, inscription);

          return manager.findOne(PlayerEntity, {
            where: { id: player.id },
            relations: { inscriptions: { team: { tournoi: true } } },
          });
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.add');
        throw error;
      }
    }

    async addInscription(playerId: string, data: TeamPlayerInputDTO): Promise<TeamPlayer> {
      try {
        const player = await this.playerRepository.players.findOne({
          where: { id: playerId },
        });
        if (!player) {
          throw new NotFoundException('Player not found');
        }

        const equipe = await this.teamRepository.teams.findOne({
          where: { id: data.teamId },
          relations: { tournoi: true },
        });
        if (!equipe) {
          throw new NotFoundException('Équipe introuvable');
        }

        const already = await this.teamPlayerRepository.inscriptions.findOne({
          where: { player: { id: player.id }, team: { id: equipe.id } },
        });
        if (already) {
          throw new ConflictException('Le joueur est déjà inscrit dans cette équipe');
        }

        const saved = await this.teamPlayerRepository.inscriptions.create(
          TeamPlayerFactory.create(player, equipe, data),
        );

        // Recharger avec les relations pour retourner un objet complet (team.tournoi inclus)
        return await this.teamPlayerRepository.inscriptions.findOne({
          where: { id: (saved as any).id },
          relations: { player: true, team: { tournoi: true } },
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.addInscription');
        throw error;
      }
    }

    async edit(data: UpdatePlayerDTO, file?: Express.Multer.File): Promise<Player> {
      return this.editPlayer(data, file);
    }

    async editPlayer(data: UpdatePlayerDTO, file?: Express.Multer.File): Promise<Player> {
      try {
        const { id } = data;
        const player = id && (await this.playerRepository.players.findOne({
          where: { id: id },
          relations: { inscriptions: { team: true } },
        }));
        if (player) {
          const updated = PlayerFactory.update(player, data);
          if (file) {
            updated.avatar = file.originalname; // sera remplacé par URL Cloudinary si besoin
          }
          return await this.playerRepository.players.update(updated);
        }
        throw new NotFoundException();
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.editPlayer');
        throw error;
      }
    }

    async editInscription(data: UpdateTeamPlayerDTO): Promise<TeamPlayer> {
      try {
        const inscription = await this.teamPlayerRepository.inscriptions.findOne({
          where: { id: data.id },
          relations: { player: true, team: { tournoi: true } },
        });
        if (!inscription) {
          throw new NotFoundException('Inscription introuvable');
        }
        return await this.teamPlayerRepository.inscriptions.update(
          TeamPlayerFactory.update(inscription, data),
        );
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.editInscription');
        throw error;
      }
    }

    async setState(id: string): Promise<boolean> {
      const player = await this.playerRepository.players.findOneBy({ id });
      if (!player) throw new NotFoundException('Joueur introuvable');
      player.isSuspended = !player.isSuspended;
      await this.playerRepository.players.update(player);
      return true;
    }

    async remove(id: string): Promise<boolean> {
      try {
        const player = await this.playerRepository.players.findOne({
          where: { id: id },
          relations: { inscriptions: true },
        });
        if (!player) {
          return false;
        }
        if (player.inscriptions?.length) {
          throw new ConflictException(
            'Le joueur a encore des inscriptions actives. Supprimez d\'abord les inscriptions.',
          );
        }
        return await this.playerRepository.players.remove(player).then(() => true);
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.remove');
        throw error;
      }
    }

    async removeInscription(inscriptionId: string): Promise<boolean> {
      try {
        const inscription = await this.teamPlayerRepository.inscriptions.findOne({
          where: { id: inscriptionId },
          relations: { player: true, team: true },
        });
        if (!inscription) {
          return false;
        }
        await this.teamPlayerRepository.inscriptions.remove(inscription);
        return true;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PlayerService.removeInscription');
        return false;
      }
    }
  }