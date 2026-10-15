import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PlatformRole } from '../../domain/account.enum';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../../organization/framework/database/schema/organization_member.entity';

const ORG_ADMIN_ROLES = [OrganizationRole.OWNER, OrganizationRole.ADMIN];

@Injectable()
export class OrganizationStatsGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const account = request.account || request.user;
    if (!account) {
      throw new UnauthorizedException('Compte non authentifié');
    }

    if (account.platformRole === PlatformRole.SUPER_ADMIN) {
      const organisationId = request.query?.organisationId;
      if (!organisationId) {
        throw new BadRequestException(
          'organisationId est obligatoire pour un SUPER_ADMIN',
        );
      }
      const org = await this.dataSource.getRepository(OrganizationEntity).findOne({
        where: { id: organisationId },
      });
      if (!org) {
        throw new NotFoundException('Organisation introuvable');
      }
      request.statsOrganizationId = org.id;
      return true;
    }

    const memberships = await this.dataSource.getRepository(OrganizationMemberEntity).find({
      where: { account: { id: account.id }, isActive: true },
      relations: { organization: true },
      order: { createdAt: 'DESC' },
    });

    const adminMembership = memberships.find(
      (m) => ORG_ADMIN_ROLES.includes(m.role) && m.organization,
    );
    if (!adminMembership) {
      throw new ForbiddenException(
        'Adhésion active avec rôle OWNER ou ADMIN requise',
      );
    }

    request.statsOrganizationId = adminMembership.organization.id;
    return true;
  }
}
