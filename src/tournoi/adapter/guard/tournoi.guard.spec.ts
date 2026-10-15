import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../../organization/framework/database/schema/organization_member.entity';
import { TournoiEntity } from '../../framework/database/schema/tournoi.entity';
import {
  TournoiMemberEntity,
  TournoiRole,
} from '../../framework/database/schema/tournoi_member.entity';
import { TournoiGuard } from './tournoi.guard';

describe('TournoiGuard', () => {
  const account = { id: 'account-1', platformRole: 'USER' };
  const request = { account, params: { tournoiId: 'tournoi-1' } };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => undefined,
    getClass: () => undefined,
  };

  it('allows an active organization admin to access its tournament', async () => {
    const dataSource = {
      getRepository: (entity: unknown) => {
        if (entity === TournoiMemberEntity) {
          return { findOne: jest.fn().mockResolvedValue(null) };
        }
        if (entity === TournoiEntity) {
          return {
            findOne: jest.fn().mockResolvedValue({
              id: 'tournoi-1',
              organization: { id: 'organization-1' },
            }),
          };
        }
        if (entity === OrganizationMemberEntity) {
          return {
            findOne: jest.fn().mockResolvedValue({
              role: OrganizationRole.ADMIN,
              isActive: true,
            }),
          };
        }
        throw new Error('Unexpected repository');
      },
    };
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    };
    const guard = new TournoiGuard(
      dataSource as unknown as DataSource,
      reflector as unknown as Reflector,
    );

    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(request['tournoiMembership']).toEqual(
      expect.objectContaining({ role: TournoiRole.ADMIN, isActive: true }),
    );
  });

  it('denies an organization member without an admin role', async () => {
    const dataSource = {
      getRepository: (entity: unknown) => {
        if (entity === TournoiMemberEntity) {
          return { findOne: jest.fn().mockResolvedValue(null) };
        }
        if (entity === TournoiEntity) {
          return {
            findOne: jest.fn().mockResolvedValue({
              id: 'tournoi-1',
              organization: { id: 'organization-1' },
            }),
          };
        }
        if (entity === OrganizationMemberEntity) {
          return {
            findOne: jest.fn().mockResolvedValue({
              role: OrganizationRole.STAFF,
              isActive: true,
            }),
          };
        }
        throw new Error('Unexpected repository');
      },
    };
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    };
    const guard = new TournoiGuard(
      dataSource as unknown as DataSource,
      reflector as unknown as Reflector,
    );

    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
