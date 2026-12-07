import {
    ConflictException,
    Injectable,
    Logger,
    NotFoundException,
    BadRequestException,
  } from '@nestjs/common';
import { IPouleService } from '../../app/module';
import { IPouleRepository, Poule } from '../../domain';
import { PouleFactory } from '../poule.factory';
import { PouleAccountDto, UpdatePouleDTO } from '../dto';
import { ITeamRepository } from '../../../team/domain';
import { Team } from '../../../team/domain';
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';
  
  @Injectable()
  export class PouleService implements IPouleService {
    private readonly logger = new Logger();
    constructor(
      private pouleRepository: IPouleRepository,
      private teamRepository: ITeamRepository
    ) {}
  
    async fetchAll(query?: PaginationQuery, tournoiId?: string): Promise<PaginatedResult<Poule>> {
      try {
        const where = tournoiId ? { tournoi: { id: tournoiId } } : {};
        return await paginateQuery(this.pouleRepository.poules, query, {
          where,
          relations: {
            equipes: true
          }
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PouleService.fetchAll');
        throw error;
      }
    }
  
    async fetchOne(id: string, tournoiId?: string): Promise<Poule> {
      try {
        const where: any = { id };
        if (tournoiId) where.tournoi = { id: tournoiId };
        const poule = await this.pouleRepository.poules.findOne({
          where,
          relations: { equipes: true }
        });
        if (poule) {
          return poule;
        }
        throw new NotFoundException('Poule not found');
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PouleService.fetchOne');
        throw error;
      }
    }
  
    async search(data: Partial<Poule>, tournoiId?: string): Promise<Poule> {
      const where: any = { ...data };
      if (tournoiId) where.tournoi = { id: tournoiId };
      return await this.pouleRepository.poules.findOne({ where });
    }
  
    async add(
      data: PouleAccountDto,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<Poule> {
      try {
        const { name, equipes } = data;
        const findWhere: any = { name };
        if (tournoiId) findWhere.tournoi = { id: tournoiId };
        const existed = await this.pouleRepository.poules.findOne({ where: findWhere });
        if (existed)
          throw new ConflictException('Poule already exist in this tournament');

        // Only teams from this tournament if tournoiId specified
        const teamWhere = tournoiId
          ? equipes.map((id) => ({
              id,
              tournoi: { id: tournoiId },
              ...(organizationId
                ? { createdByOrganizationId: organizationId }
                : {}),
            }))
          : equipes.map((id) => ({ id }));
        const teams = await this.teamRepository.teams.find({
          where: teamWhere,
        });

        if (teams.length !== equipes.length) {
          throw new BadRequestException('One or more teams do not belong to this tournament');
        }

        const pouleData = await PouleFactory.create(data, []);
        if (tournoiId) {
          pouleData.tournoi = { id: tournoiId } as Poule['tournoi'];
        }
        const poule = await this.pouleRepository.poules.create(pouleData);
        teams.forEach((team) => {
          team.poule = { id: poule.id } as Poule;
        });
        if (teams.length) await this.teamRepository.teams.updateMany(teams);
        poule.equipes = teams;
        return poule;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PouleService.add');
        throw error;
      }
    }
  
    async edit(
      data: UpdatePouleDTO,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<Poule> {
      try {
        const { id } = data;
        const where: any = { id };
        if (tournoiId) where.tournoi = { id: tournoiId };
        const poule = await this.pouleRepository.poules.findOne({
          where,
          relations: { equipes: true },
        });
        if (poule) {
          let teams: Team[] | undefined;
          let teamsToPreserve: Team[] = [];
          if (data.equipes) {
            const teamWhere = data.equipes.map((id) => ({
              id,
              ...(tournoiId ? { tournoi: { id: tournoiId } } : {}),
              ...(organizationId
                ? { createdByOrganizationId: organizationId }
                : {}),
            }));
            teams = await this.teamRepository.teams.find({ where: teamWhere });
            if (teams.length !== data.equipes.length) {
              throw new BadRequestException(
                'Une ou plusieurs équipes ne font pas partie de ce tournoi et de cette organisation',
              );
            }
          }
          if (teams) {
            const assignedTeamIds = new Set(teams.map((team) => team.id));
            const existingTeams = poule.equipes ?? [];
            const teamsToDetach = existingTeams.filter(
              (team) =>
                (!organizationId ||
                  team.createdByOrganizationId === organizationId) &&
                !assignedTeamIds.has(team.id),
            );
            teamsToPreserve = existingTeams.filter(
              (team) =>
                organizationId &&
                team.createdByOrganizationId !== organizationId,
            );
            teamsToDetach.forEach((team) => {
              team.poule = null;
            });
            teams.forEach((team) => {
              team.poule = { id: poule.id } as Poule;
            });
            const teamsToSave = [...teamsToDetach, ...teams];
            if (teamsToSave.length) {
              await this.teamRepository.teams.updateMany(teamsToSave);
            }
          }
          const updated = await this.pouleRepository.poules.update(
            PouleFactory.update(
              poule,
              data,
              teams ? [...teamsToPreserve, ...teams] : undefined,
            ),
          );
          if (teams) {
            updated.equipes = [...teamsToPreserve, ...teams];
          }
          return updated;
        }
        throw new NotFoundException();
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PouleService.editPoule');
        throw error;
      }
    }
  
    async setState(id: string, tournoiId?: string): Promise<boolean> {
      return false;
    }
  
    async remove(
      id: string,
      tournoiId?: string,
      organizationId?: string,
    ): Promise<boolean> {
      try {
        const where: any = { id };
        if (tournoiId) where.tournoi = { id: tournoiId };
        const poule = await this.pouleRepository.poules.findOne({
          where,
          relations: { equipes: true },
        });
        
        if (poule) {
          const teamsToDetach = (poule.equipes ?? []).filter(
            (team) =>
              !organizationId ||
              team.createdByOrganizationId === organizationId,
          );
          teamsToDetach.forEach((team) => {
            team.poule = null;
          });
          if (teamsToDetach.length) {
            await this.teamRepository.teams.updateMany(teamsToDetach);
          }
          await this.pouleRepository.poules.remove(poule);
          return true;
        }
        return false;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::PouleService.remove');
        throw error;
      }
    }
  }