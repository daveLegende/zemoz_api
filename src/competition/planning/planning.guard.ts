import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PlatformRole } from '../../account/domain/account.enum';

@Injectable()
export class TournamentPlanningGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const account = request.account;
    if (!account) throw new UnauthorizedException('Compte non authentifié');
    if (account.platformRole === PlatformRole.SUPER_ADMIN) return true;

    const tournamentId = request.params?.tournamentId;
    const access = await this.dataSource.query(
      `SELECT 1
       FROM tournois t
       JOIN organization_member om
         ON om.organization_id = t.organization_id
       WHERE t.id = $1 AND om.account_id = $2
         AND om."isActive" = true
         AND om.role IN ('OWNER', 'ADMIN', 'MANAGER')
       LIMIT 1`,
      [tournamentId, account.id],
    );
    if (!access.length) {
      throw new ForbiddenException(
        "Accès réservé à l'organisation propriétaire du tournoi",
      );
    }
    return true;
  }
}
