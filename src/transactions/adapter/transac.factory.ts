import { Transaction } from "../domain";
import { ICreateTransactionDTO, IUpdateTransactionDTO } from "../app/dto";
import { Account } from "../../account/domain/account.model";

export abstract class TransactionFactory {
    static async create(
        data: ICreateTransactionDTO,
        account: Account,
        processedBy?: Account,
    ): Promise<Transaction> {
        const transaction = new Transaction();

        transaction.phone = data.phone;
        transaction.account = account;
        transaction.processedBy = processedBy;
        transaction.amount = data.amount;
        transaction.type = data.type;
        transaction.frais = data.frais;

        return transaction;
    }

    static update(transaction: Transaction, data: IUpdateTransactionDTO): Transaction {
        transaction.type = data.type ?? transaction.type;
        transaction.amount = data.amount ?? transaction.amount;
        transaction.phone = transaction.phone;
        transaction.account = transaction.account;
        transaction.frais = transaction.frais;
    
        return transaction;
    }
    
    static getTransaction(transaction: Transaction): Transaction {
        if (transaction) {
          const account = TransactionFactory.getAccountSummary(transaction.account);
          const processedBy = TransactionFactory.getAccountSummary(transaction.processedBy);
          return {
            id: transaction.id,
            type: transaction.type,
            amount: transaction.amount,
            phone: transaction.phone,
            account,
            user: account,
            admin: processedBy,
            recipient: account,
            processedBy,
            frais: transaction.frais,
            createdAt: transaction.createdAt,
            updatedAt: transaction.updatedAt,
            deletedAt: transaction.deletedAt
          };
        }
    }

    private static getAccountSummary(account?: Partial<Account>): Partial<Account> | undefined {
        if (!account) return undefined;
        return {
            id: account.id,
            firstname: account.firstname,
            lastname: account.lastname,
            email: account.email,
            phone: account.phone,
        };
    }
}