import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { IOrganizationAccountService } from '../../app/module';
import { IOrganizationAccountRepository } from '../../domain';
import { OrganizationAccountFactory } from '../organization_account.factory';

@Injectable()
export class OrganizationAccountService implements IOrganizationAccountService {
  private readonly logger = new Logger(OrganizationAccountService.name);

  constructor(private organizationAccountRepository: IOrganizationAccountRepository) {}

  async fetchDashboard(organizationId: string) {
    try {
      const account = await this.organizationAccountRepository.organizationAccounts.findOne({
        where: { organization: { id: organizationId } },
        relations: { organization: true },
      });
      if (!account) {
        throw new NotFoundException(`Compte de trésorerie introuvable pour l'organisation ${organizationId}`);
      }
      return OrganizationAccountFactory.getDashboard(account);
    } catch (error) {
      this.logger.error(error.message, 'ERROR::OrganizationAccountService.fetchDashboard');
      throw error;
    }
  }
}
