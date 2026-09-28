import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationAccountEntity } from './schema/organization_account.entity';
import { IOrganizationAccountRepository } from '../../domain/data.abstract';
import { OrganizationAccountRepository } from './organization_account.repository';
import { OrganizationAccountSubscriber } from './organization_account.subscriber';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';

@Module({
  imports: [TypeOrmModule.forFeature([OrganizationAccountEntity, OrganizationEntity])],
  providers: [
    {
      provide: IOrganizationAccountRepository,
      useClass: OrganizationAccountRepository,
    },
    OrganizationAccountSubscriber,
  ],
  exports: [IOrganizationAccountRepository],
})
export class OrganizationAccountRepositoryModule {}
