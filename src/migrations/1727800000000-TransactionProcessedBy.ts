import { MigrationInterface, QueryRunner } from 'typeorm';

export class TransactionProcessedBy1727800000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS processed_by_id uuid
          REFERENCES accounts(id) ON DELETE SET NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE transactions
        DROP COLUMN IF EXISTS processed_by_id;
    `);
  }
}
