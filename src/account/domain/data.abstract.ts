import { Account } from './account.model';
import { IGenericRepository } from '../../igeneric.interface';

export abstract class IAccountRepository {
  abstract accounts: IGenericRepository<Account>;
  abstract users: IGenericRepository<Account>;
  abstract admins: IGenericRepository<Account>;
}
