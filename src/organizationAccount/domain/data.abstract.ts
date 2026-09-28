import { IGenericRepository } from '../../igeneric.interface';
import { OrganizationAccount } from './organization_account.model';

export abstract class IOrganizationAccountRepository {
  abstract organizationAccounts: IGenericRepository<OrganizationAccount>;
}
