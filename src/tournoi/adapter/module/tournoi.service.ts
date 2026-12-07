import {
    ConflictException,
    Inject,
    Injectable,
    Logger,
    NotFoundException,
  } from '@nestjs/common';
import { ITournoiService } from '../../app/module';
import { ITournoiRepository, Tournoi } from '../../domain';
import { TournoiAccoutDTO, UpdateTournoiDTO } from '../dto';
import { TournoiFactory } from '../tournoi.factory';
import { IFileStorage } from '../../../shared/domain/file-storage.interface';
import { Express } from 'express';
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';
  
@Injectable()
export class TournoiService implements ITournoiService {
  private readonly logger = new Logger();
  constructor(
    private tournoiRepository: ITournoiRepository,
    @Inject('IFileStorage')
    private readonly cloudinaryService: IFileStorage,
  ) {}

  async fetchAll(query?: PaginationQuery): Promise<PaginatedResult<Tournoi>> {
    try {
      return await paginateQuery(this.tournoiRepository.tournois, query, {
        relations: { organization: true },
      });
    } catch (error) {
      this.logger.error(error.message, 'ERROR::TournoiService.fetchAll');
      throw error;
    }
  }

  async fetchOne(id: string): Promise<Tournoi> {
    try {
      const tournoi = await this.tournoiRepository.tournois.findOne(
        {
          where: { id: id },
          relations: { organization: true },
        }
      );
      if (tournoi) {
        return tournoi;
      }
      throw new NotFoundException('Tournoi not found');
    } catch (error) {
      this.logger.error(error.message, 'ERROR::TournoiService.fetchOne');
      throw error;
    }
  }

  async search(data: Partial<Tournoi>): Promise<Tournoi> {
    return await this.tournoiRepository.tournois.findOneBy({ ...data });
  }

  async add(
    data: TournoiAccoutDTO,
    file?: Express.Multer.File,
  ): Promise<Tournoi> {
    try {
      const { name, editionName, edition, annee } = data;
      const existed = await this.tournoiRepository.tournois.findOneBy({ name });
      if (existed) throw new ConflictException('Tournoi already exist');
      
      const logoUrl = file
        ? await this.cloudinaryService.upload(file, 'tournois')
        : undefined;
      const tournoiData = await TournoiFactory.create(data);
      tournoiData.logo = logoUrl;
      const tournoi = await this.tournoiRepository.tournois.create(tournoiData);

      return tournoi;
    } catch (error) {
      this.logger.error(error.message, 'ERROR::TournoiService.add');
      throw error;
    }
  }

  async edit(data: UpdateTournoiDTO): Promise<Tournoi> {
    try {
      const { id } = data;
      const tournoi = id && (await this.tournoiRepository.tournois.findOne(
        {
          where: { id: id },
        }
      ));
      if (tournoi) {
        return await this.tournoiRepository.tournois.update(
          TournoiFactory.update(tournoi, data),
        );
      }
      throw new NotFoundException();
    } catch (error) {
      this.logger.error(error.message, 'ERROR::TournoiService.editTournoi');

      throw error;
    }
  }

  async setState(id: string): Promise<boolean> {
    return false;
  }

  async remove(id: string): Promise<boolean> {
    try {
      const tournoi = await this.tournoiRepository.tournois.findOne(
        {
          where: { id: id },
        }
      );
      if (tournoi) {
        return await this.tournoiRepository.tournois.remove(tournoi).then(() => true);
      }
      return false;
    } catch (error) {
      this.logger.error(error.message, 'ERROR::TournoiService.remove');
      return false;
    }
  }
}
