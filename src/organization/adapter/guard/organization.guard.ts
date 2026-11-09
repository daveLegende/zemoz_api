// import {
//   CanActivate,
//   ExecutionContext,
//   ForbiddenException,
//   Injectable,
//   UnauthorizedException,
// } from '@nestjs/common';
// import { Reflector } from '@nestjs/core';
// import { DataSource } from 'typeorm';
// import { OrganizationMemberEntity, OrganizationRole } from '../../framework/database/schema/organization_member.entity';
// import { isOrganizationPlatformRole, PlatformRole } from '../../../account/domain/account.enum';
// import { REQUIRE_ROLE_KEY, RequireRoleOptions } from '../../../account/adapter/guard/require-role.decorator';

// @Injectable()
// export class OrganizationGuard implements CanActivate {
//   constructor(
//     private readonly dataSource: DataSource,
//     private readonly reflector: Reflector,
//   ) {}

//   async canActivate(context: ExecutionContext): Promise<boolean> {
//     const request = context.switchToHttp().getRequest();
//     const account = request['account'] || request['admin'] || request['user'];
//     const roleOptions = this.reflector.getAllAndOverride<RequireRoleOptions>(REQUIRE_ROLE_KEY, [
//       context.getHandler(),
//       context.getClass(),
//     ]);

//     if (!account) {
//       throw new UnauthorizedException('Compte non authentifié');
//     }

//     // SUPER_ADMIN a accès à tout, sauf si la route l'exclut explicitement.
//     if (account.platformRole === PlatformRole.SUPER_ADMIN && roleOptions?.allowPlatformSuperAdmin !== false) {
//       return true;
//     }

//     const organizationId =
//       request.params?.organizationId ||
//       request.headers['x-organization-id'] ||
//       request.query?.organizationId ||
//       request.body?.organizationId;

//     // if (!organizationId) {
//     //   if (roleOptions?.organizationScopeOptional) {
//     //     return true;
//     //   }
//     //   throw new ForbiddenException("Identifiant d'organisation requis");
//     // }

//     if (!organizationId) {
//       if (roleOptions?.organizationScopeOptional) {
//         if (isOrganizationPlatformRole(account.platformRole)) {
//           const memberships = await this.dataSource
//             .getRepository(OrganizationMemberEntity)
//             .find({
//               where: { account: { id: account.id }, isActive: true },
//               relations: { organization: true },
//             });
//           request['organizationIds'] = memberships.map((m) => m.organization.id);
//         }
//         return true;
//       }
//       throw new ForbiddenException("Identifiant d'organisation requis");
//     }
//     const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
//     const membership = await memberRepo.findOne({
//       where: {
//         account: { id: account.id },
//         organization: { id: organizationId },
//         isActive: true,
//       },
//     });

//     if (!membership) {
//       throw new ForbiddenException('Accès refusé à cette organisation');
//     }

//     if (roleOptions?.organizationRole) {
//       const requiredRoles = Array.isArray(roleOptions.organizationRole)
//         ? roleOptions.organizationRole
//         : [roleOptions.organizationRole];

//       if (membership.role !== OrganizationRole.ADMIN && !requiredRoles.includes(membership.role)) {
//         throw new ForbiddenException('Rôle insuffisant dans cette organisation');
//       }
//     }

//     request['organizationMembership'] = membership;
//     return true;
//   }
// }

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { OrganizationMemberEntity, OrganizationRole } from '../../framework/database/schema/organization_member.entity';
import { PlatformRole } from '../../../account/domain/account.enum';
import { REQUIRE_ROLE_KEY, RequireRoleOptions } from '../../../account/adapter/guard/require-role.decorator';

@Injectable()
export class OrganizationGuard implements CanActivate {
  constructor(
    private readonly dataSource: DataSource,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const account = request['account'] || request['admin'] || request['user'];
    const roleOptions = this.reflector.getAllAndOverride<RequireRoleOptions>(REQUIRE_ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!account) {
      throw new UnauthorizedException('Compte non authentifié');
    }

    // SUPER_ADMIN a accès à tout, sauf si la route l'exclut explicitement.
    if (account.platformRole === PlatformRole.SUPER_ADMIN && roleOptions?.allowPlatformSuperAdmin !== false) {
      return true;
    }

    const organizationId =
      request.params?.organizationId ||
      request.headers['x-organization-id'] ||
      request.query?.organizationId ||
      request.body?.organizationId;

    if (!organizationId) {
      if (roleOptions?.organizationScopeOptional) {
        const memberships = await this.dataSource
          .getRepository(OrganizationMemberEntity)
          .find({
            where: { account: { id: account.id }, isActive: true },
            relations: { organization: true },
            order: { createdAt: 'DESC' },
          });
        const requiredRoles = roleOptions.organizationRole
          ? Array.isArray(roleOptions.organizationRole)
            ? roleOptions.organizationRole
            : [roleOptions.organizationRole]
          : undefined;
        const organizationMembership = memberships.find(
          (membership) =>
            membership.organization &&
            (!requiredRoles ||
              membership.role === OrganizationRole.ADMIN ||
              requiredRoles.includes(membership.role)),
        );

        if (organizationMembership) {
          request['organizationMembership'] = organizationMembership;
          request['organizationIds'] = [organizationMembership.organization.id];
        }
        return true;
      }
      throw new ForbiddenException("Identifiant d'organisation requis");
    }
    const membership = await this.dataSource
      .getRepository(OrganizationMemberEntity)
      .findOne({
        where: {
          account: { id: account.id },
          organization: { id: organizationId },
          isActive: true,
        },
      });

    if (!membership) {
      throw new ForbiddenException('Accès refusé à cette organisation');
    }

    if (roleOptions?.organizationRole) {
      const requiredRoles = Array.isArray(roleOptions.organizationRole)
        ? roleOptions.organizationRole
        : [roleOptions.organizationRole];

      if (membership.role !== OrganizationRole.ADMIN && !requiredRoles.includes(membership.role)) {
        throw new ForbiddenException('Rôle insuffisant dans cette organisation');
      }
    }

    request['organizationMembership'] = membership;
    return true;
  }
}