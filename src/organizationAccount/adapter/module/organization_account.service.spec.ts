import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';
import { OrganizationAccountEntity } from '../../framework/database/schema/organization_account.entity';
import { OrganizationAccountService } from './organization_account.service';

describe('OrganizationAccountService.fetchDashboard', () => {
  it('initializes a missing treasury account for an existing organization', async () => {
    const organization = { id: 'organization-1' };
    const manager = {
      findOne: jest.fn(async (entity: unknown) => {
        if (entity === OrganizationEntity) return organization;
        if (entity === OrganizationAccountEntity) return null;
        return null;
      }),
      create: jest.fn((_entity: unknown, data: object) => data),
      save: jest.fn(async (_entity: unknown, data: object) => data),
    };
    const dataSource = {
      transaction: jest.fn(
        async (callback: (transactionManager: typeof manager) => unknown) =>
          callback(manager),
      ),
    };
    const service = new OrganizationAccountService(
      dataSource as unknown as DataSource,
    );

    await expect(service.fetchDashboard('organization-1')).resolves.toEqual({
      tresorerie: 0,
      expositionOuverte: 0,
      disponible: 0,
    });
    expect(manager.create).toHaveBeenCalledWith(
      OrganizationAccountEntity,
      expect.objectContaining({
        organization,
        tresorerie: 0,
        expositionOuverte: 0,
      }),
    );
    expect(manager.save).toHaveBeenCalledWith(
      OrganizationAccountEntity,
      expect.objectContaining({ tresorerie: 0, expositionOuverte: 0 }),
    );
  });

  it('returns the existing treasury account without resetting its balance', async () => {
    const account = {
      tresorerie: 1250,
      expositionOuverte: 250,
    };
    const manager = {
      findOne: jest.fn(async (entity: unknown) =>
        entity === OrganizationEntity ? { id: 'organization-1' } : account,
      ),
      create: jest.fn(),
      save: jest.fn(),
    };
    const dataSource = {
      transaction: jest.fn(
        async (callback: (transactionManager: typeof manager) => unknown) =>
          callback(manager),
      ),
    };
    const service = new OrganizationAccountService(
      dataSource as unknown as DataSource,
    );

    await expect(service.fetchDashboard('organization-1')).resolves.toEqual({
      tresorerie: 1250,
      expositionOuverte: 250,
      disponible: 1000,
    });
    expect(manager.create).not.toHaveBeenCalled();
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown organization without creating a treasury', async () => {
    const manager = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      save: jest.fn(),
    };
    const dataSource = {
      transaction: jest.fn(
        async (callback: (transactionManager: typeof manager) => unknown) =>
          callback(manager),
      ),
    };
    const service = new OrganizationAccountService(
      dataSource as unknown as DataSource,
    );

    await expect(
      service.fetchDashboard('missing-organization'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(manager.findOne).toHaveBeenCalledTimes(1);
    expect(manager.create).not.toHaveBeenCalled();
  });
});
