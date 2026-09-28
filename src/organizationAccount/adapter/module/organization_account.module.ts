import { Module } from '@nestjs/common';
import { OrganizationAccountRepositoryModule } from '../../framework/database/organization_account.repository.module';
import { IOrganizationAccountService } from '../../app/module';
import { OrganizationAccountService } from './organization_account.service';
import { OrganizationAccountController } from './organization_account.controller';
import { OrganizationModule } from '../../../organization/adapter/module/organization.module';

@Module({
  imports: [OrganizationAccountRepositoryModule, OrganizationModule],
  controllers: [OrganizationAccountController],
  providers: [{ provide: IOrganizationAccountService, useClass: OrganizationAccountService }],
  exports: [IOrganizationAccountService, OrganizationAccountRepositoryModule],
})
export class OrganizationAccountModule {}
