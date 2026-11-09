import { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowEmailOnlyAccounts1727900000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "accounts"
        ALTER COLUMN "phone" DROP NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "accounts"
        ALTER COLUMN "phone" SET NOT NULL;
    `);
  }
}
