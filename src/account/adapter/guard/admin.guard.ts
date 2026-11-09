import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AccountGuard } from './account.guard';
import {
  PlatformRole,
} from '../../domain/account.enum';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly accountGuard: AccountGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.accountGuard.canActivate(context);
    const request = context.switchToHttp().getRequest();
    const platformRole = request.account?.platformRole;

    if (
      platformRole !== PlatformRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException('Privilèges administrateur requis');
    }
    return true;
  }
}