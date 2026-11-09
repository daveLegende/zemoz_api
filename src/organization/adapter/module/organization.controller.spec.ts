import { ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { OrganizationEntity } from '../../framework/database/schema/organization.entity';
import { OrganizationMemberEntity, OrganizationRole } from '../../framework/database/schema/organization_member.entity';
import { OrganizationController } from './organization.controller';

describe('OrganizationController', () => {
  it('creates an organization, its owner account, and returns the initial credentials', async () => {
    const savedAccounts: Partial<AccountEntity>[] = [];
    const savedOrganizations: Partial<OrganizationEntity>[] = [];
    const savedMembers: Partial<OrganizationMemberEntity>[] = [];
    const manager = {
      getRepository: (entity: unknown) => {
        if (entity === AccountEntity) {
          return {
            findOneBy: jest.fn().mockResolvedValue(null),
            create: jest.fn((value) => value),
            save: jest.fn(async (value) => {
              savedAccounts.push(value);
              return value;
            }),
          };
        }
        if (entity === OrganizationEntity) {
          return {
            create: jest.fn((value) => value),
            save: jest.fn(async (value) => {
              savedOrganizations.push(value);
              return value;
            }),
          };
        }
        return {
          create: jest.fn((value) => value),
          save: jest.fn(async (value) => {
            savedMembers.push(value);
            return value;
          }),
        };
      },
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    } as unknown as DataSource;
    const controller = new OrganizationController(dataSource);

    const result = await controller.create({
      name: 'Club de test',
      slug: 'club-de-test',
      email: 'owner@example.com',
    });

    expect(savedOrganizations).toHaveLength(1);
    expect(savedAccounts).toHaveLength(1);
    expect(savedAccounts[0]).toMatchObject({
      email: 'owner@example.com',
      phone: null,
      isActivated: true,
    });
    expect(savedAccounts[0]?.password).not.toBe('Password123!');
    expect(savedMembers).toHaveLength(1);
    expect(savedMembers[0]).toMatchObject({
      organization: savedOrganizations[0],
      account: savedAccounts[0],
      role: OrganizationRole.OWNER,
      isActive: true,
    });
    expect(result.credentials).toEqual({
      email: 'owner@example.com',
      password: 'Password123!',
    });
  });

  it('rejects an email that already has an account', async () => {
    const save = jest.fn();
    const manager = {
      getRepository: () => ({
        findOneBy: jest.fn().mockResolvedValue({ id: 'existing-account' }),
        create: jest.fn(),
        save,
      }),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    } as unknown as DataSource;
    const controller = new OrganizationController(dataSource);

    await expect(
      controller.create({
        name: 'Club de test',
        slug: 'club-de-test',
        email: 'existing@example.com',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(save).not.toHaveBeenCalled();
  });
});
