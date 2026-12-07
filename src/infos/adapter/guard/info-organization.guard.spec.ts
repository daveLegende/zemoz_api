import {
  ExecutionContext,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PlatformRole } from '../../../account/domain/account.enum';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from '../../../organization/framework/database/schema/organization_member.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { InfoEntity } from '../../framework/database/schema/info.entity';
import { InfoOrganizationGuard } from './info-organization.guard';

describe('InfoOrganizationGuard', () => {
  const tournoi = {
    id: 'tournoi-1',
    organization: { id: 'organization-1' },
  };
  let request: any;
  let tournoiRepository: { findOne: jest.Mock };
  let infoRepository: { findOne: jest.Mock };
  let memberRepository: { findOne: jest.Mock };
  let dataSource: DataSource;
  let guard: InfoOrganizationGuard;

  const makeContext = (): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
    }) as ExecutionContext;

  beforeEach(() => {
    request = {
      method: 'POST',
      account: {
        id: 'account-1',
        platformRole: PlatformRole.USER,
      } as AccountEntity,
      body: { tournoiId: 'tournoi-1' },
      query: {},
      params: {},
    };
    tournoiRepository = { findOne: jest.fn().mockResolvedValue(tournoi) };
    infoRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 'info-1', tournoi }),
    };
    memberRepository = {
      findOne: jest.fn().mockResolvedValue({
        isActive: true,
        role: OrganizationRole.STAFF,
      }),
    };
    dataSource = {
      getRepository: jest.fn((entity) => {
        if (entity === TournoiEntity) return tournoiRepository;
        if (entity === InfoEntity) return infoRepository;
        if (entity === OrganizationMemberEntity) return memberRepository;
      }),
    } as unknown as DataSource;
    guard = new InfoOrganizationGuard(dataSource);
  });

  it('autorise un membre actif, quel que soit son rôle organisationnel', async () => {
    await expect(guard.canActivate(makeContext())).resolves.toBe(true);
    expect(memberRepository.findOne).toHaveBeenCalledWith({
      where: {
        account: { id: 'account-1' },
        organization: { id: 'organization-1' },
        isActive: true,
      },
    });
  });

  it('lit le tournoi dans la query avant le parsing du multipart', async () => {
    request.body = undefined;
    request.query = { tournoiId: 'tournoi-1' };

    await expect(guard.canActivate(makeContext())).resolves.toBe(true);
    expect(tournoiRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'tournoi-1' },
      relations: { organization: true },
    });
  });

  it('refuse explicitement le SUPER_ADMIN', async () => {
    request.account.platformRole = PlatformRole.SUPER_ADMIN;

    await expect(guard.canActivate(makeContext())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(dataSource.getRepository).not.toHaveBeenCalled();
  });

  it('refuse un compte sans adhésion active à l’organisation du tournoi', async () => {
    memberRepository.findOne.mockResolvedValue(null);

    await expect(guard.canActivate(makeContext())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuse le déplacement d’une info vers un autre tournoi', async () => {
    request.method = 'PATCH';
    request.body = { id: 'info-1', tournoiId: 'tournoi-2' };

    await expect(guard.canActivate(makeContext())).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(memberRepository.findOne).not.toHaveBeenCalled();
  });

  it('lit l’identifiant de l’info dans la query avant le parsing du multipart', async () => {
    request.method = 'PATCH';
    request.body = undefined;
    request.query = { id: 'info-1' };

    await expect(guard.canActivate(makeContext())).resolves.toBe(true);
    expect(infoRepository.findOne).toHaveBeenCalledWith({
      where: { id: 'info-1' },
      relations: { tournoi: { organization: true } },
    });
  });
});
