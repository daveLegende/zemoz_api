import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../framework/database/schema/organization_member.entity';
import { PlatformRole } from '../../../account/domain/account.enum';
import { OrganizationGuard } from './organization.guard';

describe('OrganizationGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector;

  const createContext = (request: Record<string, any>) =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => undefined,
      getClass: () => undefined,
    }) as never;

  it('resolves an active organization membership for a USER without an organizationId', async () => {
    const membership = {
      organization: { id: 'organization-1' },
      role: OrganizationRole.OWNER,
      isActive: true,
    };
    const find = jest.fn().mockResolvedValue([membership]);
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({ find }),
    } as unknown as DataSource;
    reflector.getAllAndOverride = jest.fn().mockReturnValue({
      organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
      organizationScopeOptional: true,
    });
    const request = {
      account: { id: 'account-1', platformRole: PlatformRole.USER },
      params: {},
      headers: {},
      query: {},
      body: {},
    };
    const guard = new OrganizationGuard(dataSource, reflector);

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);

    expect(dataSource.getRepository).toHaveBeenCalledWith(OrganizationMemberEntity);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { account: { id: 'account-1' }, isActive: true },
        order: { createdAt: 'DESC' },
      }),
    );
    expect(request['organizationIds']).toEqual(['organization-1']);
  });

  it('rejects an explicit organization when the USER has no active membership', async () => {
    const findOne = jest.fn().mockResolvedValue(null);
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({ findOne }),
    } as unknown as DataSource;
    reflector.getAllAndOverride = jest.fn().mockReturnValue({
      organizationRole: [OrganizationRole.OWNER, OrganizationRole.ADMIN],
    });
    const request = {
      account: { id: 'account-1', platformRole: PlatformRole.USER },
      params: { organizationId: 'organization-2' },
      headers: {},
      query: {},
      body: {},
    };
    const guard = new OrganizationGuard(dataSource, reflector);

    await expect(guard.canActivate(createContext(request))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(findOne).toHaveBeenCalledWith({
      where: {
        account: { id: 'account-1' },
        organization: { id: 'organization-2' },
        isActive: true,
      },
    });
  });
});
