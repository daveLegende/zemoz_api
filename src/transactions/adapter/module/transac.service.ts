import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TransactionFactory } from '../transac.factory';
import { ITransactionService } from '../../../transactions/app/module';
import { ITransactionRepository, Transaction, TransactionType } from '../../../transactions/domain';
import { PassAccountDto, TransactionAccountDto, UpdateTransactionDTO } from '../dto';
import { IUserRepository, IAdminRepository } from '../../../account/domain';
import { HashFactory } from '../../../account/adapter/guard/hash.factory';
import { asMoney } from '../../../organizationAccount/domain';
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';
  
  
  @Injectable()
  export class TransactionService implements ITransactionService {
    private readonly logger = new Logger();
    constructor(
      private transactionRepository: ITransactionRepository,
      private userRepository: IUserRepository,
      private adminRepository: IAdminRepository,
    ) {}
  
    async fetchAll(query?: PaginationQuery): Promise<PaginatedResult<Transaction>> {
      try {
        return await paginateQuery(this.transactionRepository.transactions, query, {
          relations: { account: true, processedBy: true },
          order: {
            createdAt: 'ASC',
          },
        });
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TransactionService.fetchAll');
        throw error;
      }
    }
  
    async fetchOne(id: string): Promise<Transaction> {
      try {
        const Transaction = await this.transactionRepository.transactions.findOne({
          where: {id},
          relations: { account: true, processedBy: true }
        });
        if (Transaction) {
          return Transaction;
        }
        throw new NotFoundException('Transaction not found');
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TransactionService.fetchOne');
        throw error;
      }
    }
  
    async search(data: Partial<Transaction>): Promise<Transaction> {
      // const Transaction = new Transaction()
      return await this.transactionRepository.transactions.findOne({
        where: { ...data },
        relations: { account: true, processedBy: true },
      });
    }
  
    async add(data: TransactionAccountDto): Promise<Transaction> {
      try {
        const { type, phone, admin, amount, pass } = data;
        if (!type || !phone || !amount) throw new BadRequestException("Invalid crédentials");

        const adminE = await this.adminRepository.admins.findOneByID(admin);
        const userE = await this.userRepository.users.findOneBy({phone});
        // const pwd = await this.passwordRepository.find();
        
        if(!userE) throw new NotFoundException("User non trouvé");
        
        if(!adminE) throw new NotFoundException("Admin non trouvé");

        if (amount < 500) throw new BadRequestException("Le montant doit être super ou égal à 500frs");
        
        const verifyPass = await HashFactory.isRightPwd(pass, adminE.password);
        if (!verifyPass) throw new BadRequestException("Mot de passe admin incorrect");

        const pourcentage = amount * (2/100);

        if (type === TransactionType.DEPOT) {
          userE.solde = asMoney(userE.solde) + (amount - pourcentage);
          data.frais = pourcentage;
          const transac = await this.transactionRepository.transactions.create(
            await TransactionFactory.create(data, userE, adminE),
          );
          await this.userRepository.users.update(userE);
          return transac;
        } else {
          if (asMoney(userE.solde) < amount) throw new BadRequestException("Solde insuffisant");
          userE.solde = asMoney(userE.solde) - amount;
          data.frais = 0;
          const transac = await this.transactionRepository.transactions.create(
            await TransactionFactory.create(data, userE, adminE),
          );
          await this.userRepository.users.update(userE);
          return transac;
        }
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TransactionService.add');
        throw error;
      }
    }
  
    async edit(data: UpdateTransactionDTO): Promise<Transaction> {
      try {
        const { id } = data;
        const transaction = id && (await this.transactionRepository.transactions.findOneByID(id));
        if (transaction) {
          return await this.transactionRepository.transactions.update(
            TransactionFactory.update(transaction, data),
          );
        }
        throw new NotFoundException();
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TransactionService.editTransaction');
  
        throw error;
      }
    }
  
    async setState(id: string): Promise<boolean> {
      return false;
    }
  
    async remove(id: string): Promise<boolean> {
      try {
        const transaction = await this.transactionRepository.transactions.findOneByID(id);
        if (transaction) {
          return await this.transactionRepository.transactions.remove(transaction).then(() => true);
        }
        return false;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TransactionService.remove');
        return false;
      }
    }

    async userTransac(data: TransactionAccountDto): Promise<Transaction> {
      try {
        return ;
      } catch (error) {
        this.logger.error(error.message, 'ERROR::TransactionService.add');
        throw error;
      }
    };
  }
  