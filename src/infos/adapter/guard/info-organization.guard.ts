import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { DataSource } from 'typeorm';
import { PlatformRole } from '../../../account/domain/account.enum';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { OrganizationMemberEntity } from '../../../organization/framework/database/schema/organization_member.entity';
import { InfoEntity } from '../../framework/database/schema/info.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';

type AuthenticatedRequest = Request & { account: AccountEntity };

@Injectable()
export class InfoOrganizationGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const account = request.account;

    if (!account) {
      throw new UnauthorizedException('Compte non authentifié');
    }
    if (account.platformRole === PlatformRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Seuls les membres de l’organisation peuvent gérer les infos du tournoi',
      );
    }

    const infoRepository = this.dataSource.getRepository(InfoEntity);
    let tournoi: TournoiEntity;

    if (request.method === 'POST') {
      const bodyTournoiId = request.body?.tournoiId;
      const queryTournoiId = request.query?.tournoiId;
      const tournoiId =
        typeof queryTournoiId === 'string' ? queryTournoiId : bodyTournoiId;
      if (typeof tournoiId !== 'string' || !tournoiId) {
        throw new BadRequestException('tournoiId est requis');
      }
      tournoi = await this.dataSource.getRepository(TournoiEntity).findOne({
        where: { id: tournoiId },
        relations: { organization: true },
      });
    } else {
      const queryInfoId = request.query?.id;
      const infoId =
        request.params?.id
        ?? (typeof queryInfoId === 'string' ? queryInfoId : undefined)
        ?? request.body?.id;
      if (typeof infoId !== 'string' || !infoId) {
        throw new BadRequestException('Identifiant de l’info requis');
      }
      const info = await infoRepository.findOne({
        where: { id: infoId },
        relations: { tournoi: { organization: true } },
      });
      if (!info) {
        throw new NotFoundException('Info introuvable');
      }
      if (
        request.body?.tournoiId &&
        request.body.tournoiId !== info.tournoi?.id
      ) {
        throw new BadRequestException(
          'Le tournoi associé à une info ne peut pas être modifié',
        );
      }
      tournoi = info.tournoi;
    }

    if (!tournoi) {
      throw new NotFoundException('Tournoi introuvable');
    }
    if (!tournoi.organization) {
      throw new ForbiddenException(
        'Ce tournoi n’est rattaché à aucune organisation',
      );
    }

    const membership = await this.dataSource
      .getRepository(OrganizationMemberEntity)
      .findOne({
        where: {
          account: { id: account.id },
          organization: { id: tournoi.organization.id },
          isActive: true,
        },
      });

    if (!membership) {
      throw new ForbiddenException(
        'Vous devez être membre actif de l’organisation du tournoi',
      );
    }

    return true;
  }
}
