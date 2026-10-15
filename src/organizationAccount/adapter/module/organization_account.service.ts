import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IOrganizationAccountService } from '../../app/module';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';
import { OrganizationAccountEntity } from '../../framework/database/schema/organization_account.entity';
import { OrganizationAccountFactory } from '../organization_account.factory';

@Injectable()
export class OrganizationAccountService implements IOrganizationAccountService {
  private readonly logger = new Logger(OrganizationAccountService.name);

  constructor(private readonly dataSource: DataSource) {}

  async fetchDashboard(organizationId: string): Promise<{
    tresorerie: number;
    expositionOuverte: number;
    disponible: number;
  }> {
    try {
      const account = await this.dataSource.transaction(async (manager) => {
        const organization = await manager.findOne(OrganizationEntity, {
          where: { id: organizationId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!organization) {
          throw new NotFoundException(
            `Organisation introuvable: ${organizationId}`,
          );
        }

        const existingAccount = await manager.findOne(
          OrganizationAccountEntity,
          {
            where: { organization: { id: organizationId } },
            relations: { organization: true },
          },
        );
        if (existingAccount) return existingAccount;

        const newAccount = manager.create(OrganizationAccountEntity, {
          organization,
          tresorerie: 0,
          expositionOuverte: 0,
        });
        return manager.save(OrganizationAccountEntity, newAccount);
      });
      return OrganizationAccountFactory.getDashboard(account);
    } catch (error) {
      this.logger.error(
        error.message,
        'ERROR::OrganizationAccountService.fetchDashboard',
      );
      throw error;
    }
  }
}
