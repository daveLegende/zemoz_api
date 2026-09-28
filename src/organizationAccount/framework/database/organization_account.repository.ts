import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrganizationAccountEntity } from './schema/organization_account.entity';
import { DBGenericRepository } from '../../../_shared/framework/database.repository';
import { IOrganizationAccountRepository } from '../../domain/data.abstract';

@Injectable()
export class OrganizationAccountRepository
  implements IOrganizationAccountRepository, OnApplicationBootstrap
{
  organizationAccounts: DBGenericRepository<OrganizationAccountEntity>;

  constructor(
    @InjectRepository(OrganizationAccountEntity)
    private organizationAccountRepository: Repository<OrganizationAccountEntity>,
  ) {}

  onApplicationBootstrap(): void {
    this.organizationAccounts = new DBGenericRepository<OrganizationAccountEntity>(
      this.organizationAccountRepository,
    );
  }
}
