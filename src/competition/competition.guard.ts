import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PlatformRole } from '../account/domain/account.enum';

@Injectable()
export class TeamStaffGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const account = request.account;
    if (!account) throw new UnauthorizedException('Compte non authentifié');
    if (account.platformRole === PlatformRole.SUPER_ADMIN) return true;

    const teamId =
      request.params?.teamId || request.params?.id || request.body?.teamId;
    if (!teamId) throw new ForbiddenException('Identifiant d’équipe requis');

    const staff = await this.dataSource.query(
      `SELECT 1 FROM team_staff
       WHERE team_id = $1 AND user_id = $2`,
      [teamId, account.id],
    );
    if (!staff.length) {
      throw new ForbiddenException('Accès réservé au staff de cette équipe');
    }
    request.teamStaffTeamId = teamId;
    return true;
  }
}

@Injectable()
export class OrganizationRoleGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const account = request.account;
    if (!account) throw new UnauthorizedException('Compte non authentifié');
    if (account.platformRole === PlatformRole.SUPER_ADMIN) return true;

    const organizationId =
      request.params?.organizationId ||
      request.params?.orgId ||
      request.body?.organizationId;
    if (!organizationId) {
      throw new ForbiddenException("Identifiant d'organisation requis");
    }

    const membership = await this.dataSource.query(
      `SELECT role FROM organization_member
       WHERE organization_id = $1 AND account_id = $2 AND "isActive" = true`,
      [organizationId, account.id],
    );
    if (
      !membership.length ||
      !['OWNER', 'ADMIN', 'MANAGER'].includes(membership[0].role)
    ) {
      throw new ForbiddenException(
        'Accès réservé aux organisateurs de cette organisation',
      );
    }
    request.organizationId = organizationId;
    return true;
  }
}

@Injectable()
export class RegistrationReviewGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const account = request.account;
    if (!account) throw new UnauthorizedException('Compte non authentifié');
    if (account.platformRole === PlatformRole.SUPER_ADMIN) return true;

    const organizationId = request.params?.orgId;
    const tournamentId = request.params?.id;
    if (!organizationId || !tournamentId) {
      throw new ForbiddenException('Organisation et tournoi requis');
    }
    const access = await this.dataSource.query(
      `SELECT 1
       FROM tournois t
       JOIN organization_member om
         ON om.organization_id = t.organization_id
       WHERE t.id = $1 AND t.organization_id = $2
         AND om.account_id = $3 AND om."isActive" = true
         AND om.role IN ('OWNER', 'ADMIN', 'MANAGER')
       LIMIT 1`,
      [tournamentId, organizationId, account.id],
    );
    if (!access.length) {
      throw new ForbiddenException(
        'Accès réservé au staff de cette organisation',
      );
    }
    return true;
  }
}
